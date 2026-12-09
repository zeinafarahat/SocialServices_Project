// OWNER: Rawan (Threads integration), written with Fares
// Everything that talks to the Threads API lives here: OAuth login, long-lived tokens, fetching posts.
// Always call the API through utils/httpClient.js, and decrypt/encrypt tokens with utils/crypto.js.
//
// HOW IT WORKS (Threads has its own login, no Facebook Page needed):
//   1. buildAuthUrl()   -> user is sent to Threads to approve `threads_basic` + `threads_manage_insights`
//   2. handleCallback() -> ?code -> short-lived token (1 hour) -> long-lived token (60 days)
//                          -> GET /me for the profile
//   3. fetchPosts()     -> GET /me/threads (latest 25) + GET /{post-id}/insights for likes/replies;
//                          a token close to expiry is refreshed first
// THREADS_APP_ID / THREADS_APP_SECRET are the THREADS app ID and secret
// (Use cases > Access the Threads API > Settings), NOT the ones on the Meta "App settings > Basic" page.
import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { httpClient } from '../utils/httpClient.js';
import { decrypt, encrypt } from '../utils/crypto.js';
import { AppError } from '../utils/AppError.js';
import { LinkedAccount } from '../models/LinkedAccount.js';

const THREADS_AUTH = 'https://threads.net/oauth/authorize';
const THREADS_GRAPH = 'https://graph.threads.net';

// Passed to httpClient so its error messages say "Threads" (it also does the retries and error codes:
// TOKEN_EXPIRED, RATE_LIMITED, PLATFORM_UNREACHABLE, PLATFORM_ERROR).
const PLATFORM = 'Threads';

// threads_manage_insights is needed to read each post's like and reply counts (GET /{media-id}/insights).
// It must also be added to the app in the Meta dashboard (Use cases > Access the Threads API > Permissions),
// and accounts connected before this change must log in with Threads again to grant it.
const SCOPE = 'threads_basic,threads_manage_insights';
const INSIGHT_METRICS = 'likes,replies';
const INSIGHTS_AT_ONCE = 5; // at most 5 insights requests in flight, to stay far from rate limits
const REFRESH_WHEN_DAYS_LEFT = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

const POST_FIELDS = [
  'id',
  'media_type',
  'media_url',
  'thumbnail_url',
  'permalink',
  'username',
  'text',
  'timestamp',
  'children{media_type,media_url,thumbnail_url}',
].join(',');

/** Build the Threads authorization URL. Returns { url, state }. */
export function buildAuthUrl() {
  if (!env.threads.appId || !env.threads.callbackUrl) {
    throw new AppError(
      500,
      'Threads login is not configured on the server (THREADS_APP_ID / THREADS_CALLBACK_URL).',
      'NOT_CONFIGURED'
    );
  }
  const state = crypto.randomBytes(16).toString('hex'); // checked again in the callback
  const params = new URLSearchParams({
    client_id: env.threads.appId,
    redirect_uri: env.threads.callbackUrl,
    scope: SCOPE,
    response_type: 'code',
    state,
  });
  return { url: `${THREADS_AUTH}?${params}`, state };
}

/**
 * Exchange the ?code from the callback for tokens, then fetch the Threads profile.
 * Codes expire after 1 hour; short-lived tokens after 1 hour; long-lived tokens after 60 days.
 * @returns {Promise<{ platformUserId, username, displayName, avatarUrl, accessToken, tokenExpiresAt }>}
 *          `accessToken` is PLAIN here: the controller encrypts it before saving.
 */
export async function handleCallback({ code }) {
  // Threads appends "#_" to the code in the redirect; it is not part of the code.
  const cleanCode = String(code ?? '').replace(/#_$/, '');
  if (!cleanCode) throw new AppError(400, 'Threads did not send a login code. Please try again.', 'NO_CODE');

  // 1. code -> short-lived token (a POST with form fields)
  const short = await httpClient.post(
    `${THREADS_GRAPH}/oauth/access_token`,
    new URLSearchParams({
      client_id: env.threads.appId,
      client_secret: env.threads.appSecret,
      grant_type: 'authorization_code',
      redirect_uri: env.threads.callbackUrl,
      code: cleanCode,
    }),
    { platform: PLATFORM }
  );
  const shortToken = short.data?.access_token;
  if (!shortToken) throw new AppError(502, 'Threads did not return an access token.', 'PLATFORM_ERROR');

  // 2. short-lived -> long-lived token (about 60 days)
  const long = await httpClient.get(`${THREADS_GRAPH}/access_token`, {
    params: { grant_type: 'th_exchange_token', client_secret: env.threads.appSecret, access_token: shortToken },
    platform: PLATFORM,
  });
  const longToken = long.data?.access_token;
  if (!longToken) throw new AppError(502, 'Threads did not return a long-lived token.', 'PLATFORM_ERROR');

  // 3. who is this?
  const me = await httpClient.get(`${THREADS_GRAPH}/v1.0/me`, {
    params: { fields: 'id,username,name,threads_profile_picture_url', access_token: longToken },
    platform: PLATFORM,
  });
  const profile = me.data ?? {};
  if (!profile.id) throw new AppError(502, 'Threads did not return your profile.', 'PLATFORM_ERROR');

  return {
    platformUserId: String(profile.id),
    username: profile.username,
    displayName: profile.name || profile.username,
    avatarUrl: profile.threads_profile_picture_url,
    accessToken: longToken,
    tokenExpiresAt: expiryDate(long.data?.expires_in),
  };
}

/**
 * Extend a long-lived token before it expires (it must be at least 24 hours old and not expired yet).
 * @returns {Promise<{ accessToken: string, tokenExpiresAt: Date|undefined }>} the new token, PLAIN
 */
export async function refreshToken(account) {
  const res = await httpClient.get(`${THREADS_GRAPH}/refresh_access_token`, {
    params: { grant_type: 'th_refresh_token', access_token: decrypt(account.accessToken) },
    platform: PLATFORM,
  });
  if (!res.data?.access_token) throw new AppError(502, 'Threads did not return a refreshed token.', 'PLATFORM_ERROR');
  return { accessToken: res.data.access_token, tokenExpiresAt: expiryDate(res.data.expires_in) };
}

/**
 * Fetch the account's latest 25 posts, each with its like and reply counts.
 * We always ask for the latest 25 (no `since`), like Instagram does: posts we already have are simply
 * updated by the upsert (no duplicates), and that is how their like/reply counts stay up to date.
 * @returns {Promise<object>} the raw API JSON, with each item's insights attached as item.insights;
 *                            threads.normalizer.js turns it into Posts
 */
export async function fetchPosts(account) {
  const token = await tokenForRequest(account);

  const params = { fields: POST_FIELDS, limit: 25, access_token: token };
  const res = await httpClient.get(`${THREADS_GRAPH}/v1.0/me/threads`, { params, platform: PLATFORM });
  const body = res.data ?? {};

  if (Array.isArray(body.data)) await attachInsights(body.data, token);
  return body;
}

/**
 * Threads has no like/reply fields on a post, only a separate insights request per post.
 * A failed insights request never fails the refresh: that post just keeps its last known counts.
 */
async function attachInsights(items, token) {
  const wanted = items.filter((item) => item?.id && item.media_type !== 'REPOST_FACADE');
  let failures = 0;
  let firstError;

  // Small batches instead of 25 requests at once.
  for (let i = 0; i < wanted.length; i += INSIGHTS_AT_ONCE) {
    const batch = wanted.slice(i, i + INSIGHTS_AT_ONCE);
    await Promise.all(
      batch.map(async (item) => {
        try {
          const r = await httpClient.get(`${THREADS_GRAPH}/v1.0/${item.id}/insights`, {
            params: { metric: INSIGHT_METRICS, access_token: token },
            platform: PLATFORM,
          });
          item.insights = r.data;
        } catch (err) {
          failures += 1;
          firstError ??= err;
        }
      })
    );
  }

  if (failures > 0) {
    // Usually: the account was connected before threads_manage_insights was requested -> log in with Threads again.
    console.warn(`[threads] like/reply counts unavailable for ${failures} post(s): ${firstError?.message}`);
  }
}

/** The decrypted token; if it expires within a week we first try to extend it and save the new one. */
async function tokenForRequest(account) {
  const token = decrypt(account.accessToken);
  if (!account.tokenExpiresAt) return token;

  const msLeft = new Date(account.tokenExpiresAt).getTime() - Date.now();
  if (!Number.isFinite(msLeft) || msLeft > REFRESH_WHEN_DAYS_LEFT * DAY_MS) return token;

  try {
    const fresh = await refreshToken(account);
    await LinkedAccount.updateOne(
      { _id: account._id },
      { $set: { accessToken: encrypt(fresh.accessToken), tokenExpiresAt: fresh.tokenExpiresAt, needsReconnect: false } }
    );
    return fresh.accessToken;
  } catch (err) {
    // Not fatal: if the old token still works the fetch below succeeds; if not, it reports TOKEN_EXPIRED.
    console.warn(`[threads] could not refresh the token: ${err.message}`);
    return token;
  }
}

function expiryDate(expiresInSeconds) {
  const seconds = Number(expiresInSeconds);
  return Number.isFinite(seconds) && seconds > 0 ? new Date(Date.now() + seconds * 1000) : undefined;
}
