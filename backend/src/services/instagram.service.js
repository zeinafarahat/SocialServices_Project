// OWNER: Member 2 (Instagram integration)
// Everything that talks to the Instagram API lives here: login, tokens, fetching media.
// Always call the API through utils/httpClient.js, and decrypt/encrypt tokens with utils/crypto.js.
//
// HOW IT WORKS (Instagram API with Facebook Login):
//   Meta no longer lets NEW apps use "Instagram Login", so the user signs in with Facebook instead.
//   Their Instagram Business/Creator account must be linked to a Facebook Page.
//   1. buildAuthUrl()    -> user is sent to Facebook to approve our permissions
//   2. handleCallback()  -> ?code  -> short-lived user token -> long-lived user token
//                           -> GET /me/accounts -> the Page that has an Instagram account
//                           -> we keep that Page's access token and the Instagram account ID
//   3. fetchPosts()      -> GET /{instagram-account-id}/media with the stored Page token
// A Page token obtained from a long-lived user token does not expire, so there is nothing to refresh.
// INSTAGRAM_APP_ID / INSTAGRAM_APP_SECRET are the META APP's ID and secret (App settings > Basic).
import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { httpClient } from '../utils/httpClient.js';
import { decrypt } from '../utils/crypto.js';
import { AppError } from '../utils/AppError.js';

const GRAPH_VERSION = 'v26.0';
const FB_DIALOG = `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth`;
const GRAPH = `https://graph.facebook.com/${GRAPH_VERSION}`;

// Passed to httpClient so its error messages say "Instagram" (it also does the retries and error codes:
// TOKEN_EXPIRED, RATE_LIMITED, PLATFORM_UNREACHABLE, PLATFORM_ERROR).
const PLATFORM = 'Instagram';

const SCOPES = ['instagram_basic', 'pages_show_list', 'pages_read_engagement'];

const MEDIA_FIELDS = [
  'id',
  'caption',
  'media_type',
  'media_url',
  'thumbnail_url',
  'permalink',
  'timestamp',
  'username',
  'children{media_type,media_url,thumbnail_url}',
  // Engagement counts (no extra permission needed). like_count is left out by Instagram when the
  // owner hid the like count; the normalizer then stores null.
  'like_count',
  'comments_count',
].join(',');

/** Build the Facebook login URL. Returns { url, state }. */
export function buildAuthUrl() {
  if (!env.instagram.appId || !env.instagram.callbackUrl) {
    throw new AppError(500, 'Instagram login is not configured (INSTAGRAM_APP_ID / INSTAGRAM_CALLBACK_URL).', 'NOT_CONFIGURED');
  }
  const state = crypto.randomBytes(16).toString('hex'); // checked again in the callback (CSRF protection)
  const params = new URLSearchParams({
    client_id: env.instagram.appId,
    redirect_uri: env.instagram.callbackUrl,
    response_type: 'code',
    state,
  });
  if (env.instagram.configId) {
    // Facebook Login for Business: the permissions live in a Configuration, not in a scope list.
    params.set('config_id', env.instagram.configId);
    params.set('override_default_response_type', 'true'); // without it Meta returns a token instead of a code
  } else {
    params.set('scope', SCOPES.join(','));
  }
  return { url: `${FB_DIALOG}?${params.toString()}`, state };
}

/**
 * Exchange the ?code for tokens, then find the user's Instagram account through their Facebook Page.
 * @returns {Promise<{ platformUserId, username, displayName, avatarUrl, accessToken, tokenExpiresAt }>}
 *   accessToken is PLAIN TEXT here: the controller must encrypt() it before saving.
 *   tokenExpiresAt is undefined because a Page token does not expire.
 */
export async function handleCallback({ code }) {
  if (!code) throw new AppError(400, 'Facebook did not send a login code.', 'BAD_CALLBACK');

  // 1. code -> short-lived user token (about 1 hour)
  const shortRes = await httpClient.get(`${GRAPH}/oauth/access_token`, {
    params: {
      client_id: env.instagram.appId,
      client_secret: env.instagram.appSecret,
      redirect_uri: env.instagram.callbackUrl,
      code,
    },
    platform: PLATFORM,
  });
  const shortToken = shortRes.data?.access_token;
  if (!shortToken) throw new AppError(502, 'Facebook did not return an access token.', 'PLATFORM_ERROR');

  // 2. short-lived -> long-lived user token (about 60 days)
  const longRes = await httpClient.get(`${GRAPH}/oauth/access_token`, {
    params: {
      grant_type: 'fb_exchange_token',
      client_id: env.instagram.appId,
      client_secret: env.instagram.appSecret,
      fb_exchange_token: shortToken,
    },
    platform: PLATFORM,
  });
  const userToken = longRes.data?.access_token;
  if (!userToken) throw new AppError(502, 'Facebook did not return a long-lived token.', 'PLATFORM_ERROR');

  // 3. the user's Pages, with the Instagram account linked to each one
  const pagesRes = await httpClient.get(`${GRAPH}/me/accounts`, {
    params: {
      fields: 'id,name,access_token,instagram_business_account{id,username,name,profile_picture_url}',
      access_token: userToken,
    },
    platform: PLATFORM,
  });
  const pages = Array.isArray(pagesRes.data?.data) ? pagesRes.data.data : [];
  const page = pages.find((p) => p.instagram_business_account?.id && p.access_token);
  if (!page) {
    // Helps to find out why. Prints no tokens.
    console.warn(
      `[instagram] Facebook returned ${pages.length} Page(s); ${pages.filter((p) => p.instagram_business_account?.id).length} have a linked Instagram account.`,
      pages.map((p) => p.name)
    );
    await logTokenDiagnosis(userToken);
    throw new AppError(
      400,
      'No Instagram Business or Creator account is linked to a Facebook Page you manage. Link it to a Page in Instagram settings, then try again.',
      'NO_INSTAGRAM_ACCOUNT'
    );
  }

  const ig = page.instagram_business_account;
  return {
    platformUserId: String(ig.id),
    username: ig.username,
    displayName: ig.name || ig.username,
    avatarUrl: ig.profile_picture_url,
    accessToken: page.access_token, // Page token: never expires, so tokenExpiresAt stays empty
    tokenExpiresAt: undefined,
  };
}

/**
 * Fetch the account's latest media.
 * @param {object} account  a LinkedAccount loaded with .select('+accessToken')
 * @returns {Promise<object>} the raw API JSON; instagram.normalizer.js turns it into Posts
 */
export async function fetchPosts(account) {
  const res = await httpClient.get(`${GRAPH}/${account.platformUserId}/media`, {
    params: { fields: MEDIA_FIELDS, limit: 25, access_token: decrypt(account.accessToken) },
    platform: PLATFORM,
  });
  return res.data;
}

/** Only used when no Instagram account was found: asks Facebook who the token belongs to and what it may do. */
async function logTokenDiagnosis(userToken) {
  try {
    const [me, perms, debug] = await Promise.all([
      httpClient.get(`${GRAPH}/me`, { params: { fields: 'id,name', access_token: userToken }, platform: PLATFORM }),
      httpClient.get(`${GRAPH}/me/permissions`, { params: { access_token: userToken }, platform: PLATFORM }),
      httpClient.get(`${GRAPH}/debug_token`, {
        params: { input_token: userToken, access_token: `${env.instagram.appId}|${env.instagram.appSecret}` },
        platform: PLATFORM,
      }),
    ]);
    const d = debug.data?.data ?? {};
    console.warn('[instagram] token belongs to:', me.data?.name, me.data?.id);
    console.warn('[instagram] permissions:', (perms.data?.data ?? []).map((p) => `${p.permission}:${p.status}`).join(', ') || '(none)');
    console.warn('[instagram] token type:', d.type, '| scopes:', (d.scopes ?? []).join(', '), '| granular:', JSON.stringify(d.granular_scopes ?? []));
  } catch (err) {
    console.warn('[instagram] could not run the token diagnosis:', err.message);
  }
}
