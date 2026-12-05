// OWNER: Member 1 (X integration)
// Everything that talks to the X API lives here: OAuth token exchange, token refresh, fetching posts.
// Always call the API through utils/httpClient.js, and decrypt/encrypt tokens with utils/crypto.js.
import { notImplemented } from '../utils/AppError.js';

const X_API = 'https://api.x.com/2';

/** Build the X authorization URL (OAuth 2.0 + PKCE). Returns { url, state, codeVerifier }. */
export function buildAuthUrl() {
  // TODO (Member 1): scopes 'tweet.read users.read offline.access'; generate state + PKCE verifier/challenge.
  throw notImplemented('X authorization URL', 'Member 1');
}

/** Exchange the ?code from the callback for tokens, then fetch the X user's profile. */
export async function handleCallback({ code, codeVerifier }) {
  // TODO (Member 1): POST https://api.x.com/2/oauth2/token, then GET /2/users/me?user.fields=profile_image_url
  throw notImplemented('X OAuth callback', 'Member 1');
}

/**
 * Fetch the account's newest posts (only those newer than account.lastSinceId).
 * @returns {Promise<object>} the raw API JSON; x.normalizer.js turns it into Posts
 */
export async function fetchPosts(account) {
  // TODO (Member 1): GET `${X_API}/users/${account.platformUserId}/tweets` with since_id,
  // tweet.fields=created_at,attachments,author_id, expansions=attachments.media_keys,author_id,
  // media.fields=type,url,preview_image_url,variants, user.fields=profile_image_url
  // On a TOKEN_EXPIRED error: refresh the token once, save it, retry.
  throw notImplemented('fetching X posts', 'Member 1');
}
