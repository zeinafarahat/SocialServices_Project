// OWNER: Member 2 (Instagram integration)
// Everything that talks to the Instagram API lives here: login, long-lived tokens, fetching media.
// Always call the API through utils/httpClient.js, and decrypt/encrypt tokens with utils/crypto.js.
import { notImplemented } from '../utils/AppError.js';

const IG_GRAPH = 'https://graph.instagram.com';

/** Build the Business Login for Instagram URL. Returns { url, state }. */
export function buildAuthUrl() {
  // TODO (Member 2): scope instagram_business_basic; include a random state to check in the callback.
  throw notImplemented('Instagram authorization URL', 'Member 2');
}

/** Exchange the ?code for a short-lived token, swap it for a long-lived one (~60 days), fetch the profile. */
export async function handleCallback({ code }) {
  // TODO (Member 2): POST https://api.instagram.com/oauth/access_token,
  // then GET `${IG_GRAPH}/access_token?grant_type=ig_exchange_token`, then GET `${IG_GRAPH}/me?fields=...`
  throw notImplemented('Instagram OAuth callback', 'Member 2');
}

/**
 * Fetch the account's latest media.
 * @returns {Promise<object>} the raw API JSON; instagram.normalizer.js turns it into Posts
 */
export async function fetchPosts(account) {
  // TODO (Member 2): GET `${IG_GRAPH}/me/media?fields=id,caption,media_type,media_url,thumbnail_url,
  // permalink,timestamp,username,children{media_type,media_url,thumbnail_url}`
  throw notImplemented('fetching Instagram posts', 'Member 2');
}
