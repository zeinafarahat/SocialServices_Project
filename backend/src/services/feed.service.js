// OWNER: Member 3 (backend core & database)
// The heart of the app: syncs posts from both platforms into MongoDB and reads the combined feed back.
//
// Data flow on refresh:
//   platform API --(threads.service / instagram.service)--> raw JSON
//     --(normalizers)--> shared Post objects --(upsertPosts)--> MongoDB
//   The feed endpoint then reads from MongoDB only, sorted by createdAt.
import { AppError, notImplemented } from '../utils/AppError.js';
import { isDbConnected } from '../config/db.js';
import { LinkedAccount } from '../models/LinkedAccount.js';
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

  // Only after a successful save: remember when we last synced (the Threads service sends it as `since`),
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
  const operations = valid.map((p) => ({
    updateOne: {
      filter: { platform: p.platform, platformPostId: String(p.platformPostId) },
      update: {
        $set: {
          author: p.author,
          text: p.text ?? '',
          media: p.media ?? [],
          permalink: p.permalink,
          lastFetchedAt: now,
        },
        $setOnInsert: {
          accountId: p.accountId,
          createdAt: p.createdAt,
          firstSeenAt: now,
        },
      },
      upsert: true,
    },
  }));

  // ordered: false → MongoDB still saves the other posts if one of them fails.
  const result = await Post.bulkWrite(operations, { ordered: false });
  return {
    inserted: result.upsertedCount, // documents that did not exist before
    updated: result.matchedCount, // documents that already existed (found by platform + platformPostId)
    skipped,
  };
}

/**
 * Read the combined feed from MongoDB with optional filters.
 * @param {{ userId, platform?, accountId?, author?, from?, to?, page?, limit? }} options
 * @returns {Promise<{ posts: Array<object>, page: number, limit: number, total: number }>}
 */
export async function getFeed(options) {
  // TODO (Member 3, Mon 7 Dec): build a query from the filters, restrict to the user's accounts,
  // sort({ createdAt: -1 }), skip/limit for pagination, countDocuments for total.
  throw notImplemented('feed query', 'Member 3');
}
