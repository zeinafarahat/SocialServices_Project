// OWNER: Member 3 (backend core & database)
// The heart of the app: syncs posts from both platforms into MongoDB and reads the combined feed back.
//
// Data flow on refresh:
//   platform API --(threads.service / instagram.service)--> raw JSON
//     --(normalizers)--> shared Post objects --(upsertPosts)--> MongoDB
//   The feed endpoint then reads from MongoDB only, sorted by createdAt.
import { AppError } from '../utils/AppError.js';
import { isDbConnected } from '../config/db.js';
import { LinkedAccount, PLATFORMS } from '../models/LinkedAccount.js';
import { Post } from '../models/Post.js';
import * as threadsService from './threads.service.js';
import * as instagramService from './instagram.service.js';
import { normalizeThreadsPosts } from '../normalizers/threads.normalizer.js';
import { normalizeInstagramPosts } from '../normalizers/instagram.normalizer.js';

// For each platform: which service fetches the raw JSON, and which normalizer turns it into Posts.
// Adding a platform later = one more line here; refreshFeed itself does not change.
const PLATFORM_SYNC = {
  threads: { label: 'Threads', fetchPosts: threadsService.fetchPosts, normalize: normalizeThreadsPosts },
  instagram: { label: 'Instagram', fetchPosts: instagramService.fetchPosts, normalize: normalizeInstagramPosts },
};

/**
 * Refresh every account the user has linked, IN PARALLEL.
 * One platform failing must not stop the other: we use Promise.allSettled, not Promise.all.
 * @param {string} userId
 * @param {{ platforms?: object }} [options]  `platforms` replaces PLATFORM_SYNC in tests only
 * @returns {Promise<{ inserted: number, updated: number, errors: Array<{ platform: string, code: string, message: string }> }>}
 */
export async function refreshFeed(userId, { platforms = PLATFORM_SYNC } = {}) {
  if (!isDbConnected()) {
    throw new AppError(503, 'The database is not reachable right now. Try again in a moment.', 'DB_UNAVAILABLE');
  }

  // The tokens are `select: false` in the model, so we must ask for them explicitly.
  const accounts = await LinkedAccount.find({ userId }).select('+accessToken +refreshToken');

  // Start every account's sync at the same time. allSettled waits for ALL of them and never throws:
  // each result is either { status: 'fulfilled', value } or { status: 'rejected', reason }.
  const results = await Promise.allSettled(accounts.map((account) => syncAccount(account, platforms)));

  const summary = { inserted: 0, updated: 0, errors: [] };
  results.forEach((result, i) => {
    const account = accounts[i];
    if (result.status === 'fulfilled') {
      summary.inserted += result.value.inserted;
      summary.updated += result.value.updated;
      if (result.value.skipped > 0) {
        summary.errors.push({
          platform: account.platform,
          code: 'INVALID_POSTS',
          message: `${result.value.skipped} ${platformLabel(account.platform, platforms)} post(s) were unavailable or incomplete and were skipped.`,
        });
      }
    } else {
      summary.errors.push(toRefreshError(account, result.reason, platforms));
    }
  });

  return summary;
}

/** Fetch → normalize → save for ONE linked account. Throws if any step fails (refreshFeed catches it). */
async function syncAccount(account, platforms) {
  const platform = platforms[account.platform];
  if (!platform) {
    throw new AppError(400, `Unsupported platform: ${account.platform}`, 'UNSUPPORTED_PLATFORM');
  }

  const startedAt = new Date(); // remembered BEFORE fetching, so posts published during the fetch are not missed next time
  let raw;
  try {
    raw = await platform.fetchPosts(account); // the service (Rawan / Fares) calls the platform API
  } catch (err) {
    if (err?.code === 'TOKEN_EXPIRED') {
      // The UI can show a "Reconnect" button for this account (GET /api/me returns needsReconnect).
      await LinkedAccount.updateOne({ _id: account._id }, { $set: { needsReconnect: true } });
    }
    throw err;
  }
  const posts = platform.normalize(raw, account); // pure function: platform JSON → shared Post shape
  const counts = await upsertPosts(posts);

  // Only after a successful save: remember when we last synced,
  // and clear the "please reconnect" flag because the token clearly works.
  await LinkedAccount.updateOne({ _id: account._id }, { $set: { lastSyncedAt: startedAt, needsReconnect: false } });
  return counts;
}

/** Turn a failed sync into the `{ platform, code, message }` entry the frontend shows (see API_CONTRACT.md). */
function toRefreshError(account, err, platforms) {
  const label = platformLabel(account.platform, platforms);
  // Only our own AppError codes are passed on; raw library codes (e.g. 'ECONNRESET') become REFRESH_FAILED.
  const code = err instanceof AppError && err.code ? err.code : 'REFRESH_FAILED';

  if (code === 'NOT_IMPLEMENTED') {
    console.warn(`[refresh] ${err.message}`); // expected while teammates' stubs are unfinished
  } else if (!(err instanceof AppError) || err.statusCode >= 500) {
    console.error(`[refresh] ${label} account ${account._id} failed:`, err);
  }

  return {
    platform: account.platform,
    code,
    // AppErrors with `expose` carry a message written for users; anything else gets a safe generic one.
    message: err?.expose ? err.message : `Could not refresh ${label} right now. Please try again later.`,
  };
}

function platformLabel(platform, platforms) {
  return platforms[platform]?.label ?? platform;
}

/**
 * Insert new posts and update existing ones without ever creating duplicates.
 *
 * Each post becomes one "upsert" (update, or insert if missing) that looks the post up by
 * { platform, platformPostId }: the same pair the unique index in models/Post.js protects.
 *   - $set          fields that can change on the platform (edited caption, refreshed media URLs, new avatar)
 *   - $setOnInsert  fields written once, only when the post is new (original date, owner account, first seen)
 * All upserts go to MongoDB in ONE bulkWrite round trip.
 *
 * @param {Array<object>} posts  objects in the shared Post shape (output of a normalizer)
 * @returns {Promise<{ inserted: number, updated: number, skipped: number }>}
 *   inserted = new posts, updated = posts we already had (refreshed), skipped = invalid posts not saved
 */
export async function upsertPosts(posts) {
  if (!Array.isArray(posts) || posts.length === 0) return { inserted: 0, updated: 0, skipped: 0 };

  // Check every post against the Post schema first (required fields, allowed platform and media types).
  // An unavailable or half-empty post is skipped instead of breaking the whole refresh.
  const checks = await Promise.all(
    posts.map((p) =>
      new Post(p).validate().then(
        () => true,
        (problem) => {
          console.warn(`[upsert] skipped ${p?.platform} post ${p?.platformPostId}: ${problem.message}`);
          return false;
        }
      )
    )
  );
  const valid = posts.filter((_p, i) => checks[i]);
  const skipped = posts.length - valid.length;
  if (valid.length === 0) return { inserted: 0, updated: 0, skipped };

  const now = new Date();
  const operations = valid.map((p) => {
    const $set = {
      author: p.author,
      text: p.text ?? '',
      media: p.media ?? [],
      permalink: p.permalink,
      lastFetchedAt: now,
    };
    const $setOnInsert = {
      accountId: p.accountId,
      createdAt: p.createdAt,
      firstSeenAt: now,
    };
    addEngagement(p, now, $set, $setOnInsert);
    return {
      updateOne: {
        filter: { platform: p.platform, platformPostId: String(p.platformPostId) },
        update: { $set, $setOnInsert },
        upsert: true,
      },
    };
  });

  // ordered: false → MongoDB still saves the other posts if one of them fails.
  const result = await Post.bulkWrite(operations, { ordered: false });
  return {
    inserted: result.upsertedCount, // documents that did not exist before
    updated: result.matchedCount, // documents that already existed (found by platform + platformPostId)
    skipped,
  };
}

const ENGAGEMENT_FIELDS = ['likeCount', 'commentCount'];

/**
 * Likes and comments CHANGE over time, so unlike createdAt they go in $set (overwritten every refresh).
 * But only when the platform actually gave us a number this time: if Threads insights failed for one
 * post, we keep the last known count instead of wiping it. A brand-new post with no number starts as null.
 * (MongoDB refuses the same field in both $set and $setOnInsert, so each field goes in exactly one.)
 */
function addEngagement(post, now, $set, $setOnInsert) {
  let gotAny = false;
  for (const field of ENGAGEMENT_FIELDS) {
    if (isCount(post[field])) {
      $set[field] = post[field];
      gotAny = true;
    } else {
      $setOnInsert[field] = null;
    }
  }
  if (gotAny) $set.statsUpdatedAt = now;
}

function isCount(value) {
  return Number.isInteger(value) && value >= 0;
}

// ---------------------------------------------------------------------------------------------
// GET /api/posts: reading the combined feed
// ---------------------------------------------------------------------------------------------

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50; // a bigger ?limit= is lowered to this, so nobody can ask for the whole database at once
const MAX_AUTHOR_LENGTH = 100;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/; // "2026-12-05"
const OBJECT_ID = /^[0-9a-f]{24}$/i; // a MongoDB _id: 24 hex characters

/**
 * Read the combined feed from MongoDB, newest first, with optional filters.
 * Only ever returns posts from the logged-in user's own linked accounts.
 *
 * @param {{ userId, platform?, accountId?, author?, from?, to?, page?, limit? }} options
 *   Everything except userId comes straight from the URL (?platform=threads&page=2), so it is a string
 *   (or missing) and is validated here before it goes anywhere near the database.
 * @returns {Promise<{ posts: Array<object>, page: number, limit: number, total: number }>}
 */
export async function getFeed({ userId, ...query } = {}) {
  // 1. Check and convert the filters. Bad input → 400 INVALID_FILTER with a clear message.
  const filters = parseFeedFilters(query);
  const { page, limit } = filters;

  if (!isDbConnected()) {
    throw new AppError(503, 'The database is not reachable right now. Try again in a moment.', 'DB_UNAVAILABLE');
  }

  // 2. Which accounts belong to this user? Every query below is limited to these IDs,
  //    so one user can never read another user's posts, whatever they put in the URL.
  const myAccounts = await LinkedAccount.find({ userId }).select('_id').lean();
  let accountIds = myAccounts.map((account) => account._id);

  if (filters.accountId) {
    // Asking for one specific account: allowed only if it is one of the user's own.
    accountIds = accountIds.filter((id) => id.equals(filters.accountId));
    if (accountIds.length === 0) return { posts: [], page, limit, total: 0 };
  }

  // 3. Build the MongoDB query from the filters that were given.
  const mongoQuery = { accountId: { $in: accountIds } };
  if (filters.platform) mongoQuery.platform = filters.platform;
  if (filters.author) {
    // "contains", case-insensitive. The text is escaped first so characters like . * ( are matched literally.
    mongoQuery['author.username'] = { $regex: escapeRegex(filters.author), $options: 'i' };
  }
  if (filters.from || filters.to) {
    mongoQuery.createdAt = {};
    if (filters.from) mongoQuery.createdAt.$gte = filters.from;
    if (filters.to) mongoQuery.createdAt.$lte = filters.to;
  }

  // 4. One page of posts AND the total number of matches, both at the same time.
  //    Sorted newest first; _id breaks ties so two posts with the same time never swap places between pages.
  const [posts, total] = await Promise.all([
    Post.find(mongoQuery)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .select('-__v')
      .lean(),
    Post.countDocuments(mongoQuery),
  ]);

  return { posts, page, limit, total };
}

/**
 * Turn the raw query-string values into clean, typed filters, or throw 400 INVALID_FILTER.
 * Empty values (?author=) count as "not given", so the frontend can always send every parameter.
 */
function parseFeedFilters(query) {
  const value = (name) => {
    const raw = query[name];
    if (raw === undefined || raw === null) return undefined;
    if (typeof raw !== 'string') invalid(`"${name}" must be given once, as plain text.`); // e.g. ?platform=a&platform=b
    const trimmed = raw.trim();
    return trimmed === '' ? undefined : trimmed;
  };

  const filters = {
    page: parsePositiveInt(value('page'), 'page', DEFAULT_PAGE),
    limit: Math.min(parsePositiveInt(value('limit'), 'limit', DEFAULT_LIMIT), MAX_LIMIT),
  };

  const platform = value('platform');
  if (platform !== undefined) {
    if (!PLATFORMS.includes(platform.toLowerCase())) {
      invalid(`"platform" must be one of: ${PLATFORMS.join(', ')}.`);
    }
    filters.platform = platform.toLowerCase();
  }

  const accountId = value('accountId');
  if (accountId !== undefined) {
    if (!OBJECT_ID.test(accountId)) invalid('"accountId" is not a valid account ID.');
    filters.accountId = accountId;
  }

  const author = value('author');
  if (author !== undefined) {
    if (author.length > MAX_AUTHOR_LENGTH) invalid(`"author" can be at most ${MAX_AUTHOR_LENGTH} characters.`);
    filters.author = author;
  }

  filters.from = parseDate(value('from'), 'from', { endOfDay: false });
  filters.to = parseDate(value('to'), 'to', { endOfDay: true });
  if (filters.from && filters.to && filters.from > filters.to) {
    invalid('"from" must be on or before "to".');
  }

  return filters;
}

function parsePositiveInt(text, name, fallback) {
  if (text === undefined) return fallback;
  if (!/^\d+$/.test(text) || Number(text) < 1) invalid(`"${name}" must be a whole number of 1 or more.`);
  return Number(text);
}

/**
 * "2026-12-05" → a Date. For `to`, a plain date means the END of that day (23:59:59.999 UTC),
 * so ?to=2026-12-05 still includes a post made at 19:45 on the 5th. A full ISO time is used as given.
 * Dates are in UTC, like createdAt in the database (see API_CONTRACT.md).
 */
function parseDate(text, name, { endOfDay }) {
  if (text === undefined) return undefined;

  if (DATE_ONLY.test(text)) {
    const date = new Date(`${text}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`);
    // new Date('2026-02-30') silently becomes 2 March: reject days that do not exist.
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text) {
      invalid(`"${name}" is not a real date. Use YYYY-MM-DD, e.g. 2026-12-05.`);
    }
    return date;
  }

  const date = new Date(text);
  if (!/^\d{4}-\d{2}-\d{2}T/.test(text) || Number.isNaN(date.getTime())) {
    invalid(`"${name}" is not a valid date. Use YYYY-MM-DD, e.g. 2026-12-05.`);
  }
  return date;
}

/** Make user text safe to put inside a regular expression: "zeina.dev" must not match "zeinaXdev". */
function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function invalid(message) {
  throw new AppError(400, message, 'INVALID_FILTER');
}
