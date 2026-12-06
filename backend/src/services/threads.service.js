// OWNER: Rawan (Threads integration)
// Everything that talks to the Threads API lives here: OAuth login, long-lived tokens, fetching posts.
// Always call the API through utils/httpClient.js, and decrypt/encrypt tokens with utils/crypto.js.
//
// Threads uses the same OAuth pattern as Instagram (code -> short-lived token -> long-lived token),
// so compare notes with Fares: the two services should look almost the same.
import { notImplemented } from '../utils/AppError.js';

const THREADS_AUTH = 'https://threads.net/oauth/authorize';
const THREADS_GRAPH = 'https://graph.threads.net';

/** Build the Threads authorization URL. Returns { url, state }. */
export function buildAuthUrl() {
  // TODO (Rawan): `${THREADS_AUTH}?client_id=${env.threads.appId}&redirect_uri=${env.threads.callbackUrl}`
  //   + `&scope=threads_basic&response_type=code&state=<random string saved in the session>`
  throw notImplemented('Threads authorization URL', 'Rawan');
}

/**
 * Exchange the ?code from the callback for tokens, then fetch the Threads profile.
 * Codes expire after 1 hour; short-lived tokens after 1 hour; long-lived tokens after 60 days.
 */
export async function handleCallback({ code }) {
  // TODO (Rawan):
  // 1. POST `${THREADS_GRAPH}/oauth/access_token` (form fields: client_id, client_secret,
  //    grant_type=authorization_code, redirect_uri, code) -> { access_token, user_id }  (short-lived)
  // 2. GET `${THREADS_GRAPH}/access_token?grant_type=th_exchange_token&client_secret=...&access_token=<short>`
  //    -> { access_token, expires_in }  (long-lived, ~60 days)
  // 3. GET `${THREADS_GRAPH}/v1.0/me?fields=id,username,name,threads_profile_picture_url&access_token=<long>`
  // Return { platformUserId, username, displayName, avatarUrl, accessToken, tokenExpiresAt }
  throw notImplemented('Threads OAuth callback', 'Rawan');
}

/** Extend a long-lived token before it expires (call when tokenExpiresAt is close). */
export async function refreshToken(account) {
  // TODO (Rawan): GET `${THREADS_GRAPH}/refresh_access_token?grant_type=th_refresh_token&access_token=<long>`
  throw notImplemented('Threads token refresh', 'Rawan');
}

/**
 * Fetch the account's latest posts (only those newer than account.lastSyncedAt when it is set).
 * @returns {Promise<object>} the raw API JSON; threads.normalizer.js turns it into Posts
 */
export async function fetchPosts(account) {
  // TODO (Rawan): GET `${THREADS_GRAPH}/v1.0/me/threads` with
  //   fields=id,media_type,media_url,thumbnail_url,permalink,username,text,timestamp,
  //          children{media_type,media_url,thumbnail_url}
  //   since=<unix seconds of account.lastSyncedAt>, limit=25, access_token=<decrypted token>
  // media_type is one of TEXT_POST, IMAGE, VIDEO, CAROUSEL_ALBUM, AUDIO, REPOST_FACADE.
  throw notImplemented('fetching Threads posts', 'Rawan');
}
