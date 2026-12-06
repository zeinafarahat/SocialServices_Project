// OWNER: Member 2 (Instagram integration)
// Everything that talks to the Instagram API lives here: login, long-lived tokens, fetching media.
// Always call the API through utils/httpClient.js, and decrypt/encrypt tokens with utils/crypto.js.
import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { httpClient } from '../utils/httpClient.js';
import { decrypt } from '../utils/crypto.js';
import { AppError } from '../utils/AppError.js';

const IG_AUTH = 'https://www.instagram.com/oauth/authorize';
const IG_TOKEN = 'https://api.instagram.com/oauth/access_token';
const IG_GRAPH = 'https://graph.instagram.com';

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
].join(',');

/** Build the Business Login for Instagram URL. Returns { url, state }. */
export function buildAuthUrl() {
  if (!env.instagram.appId || !env.instagram.callbackUrl) {
    throw new AppError(500, 'Instagram login is not configured (INSTAGRAM_APP_ID / INSTAGRAM_CALLBACK_URL).', 'NOT_CONFIGURED');
  }
  const state = crypto.randomBytes(16).toString('hex'); // checked again in the callback (CSRF protection)
  const params = new URLSearchParams({
    client_id: env.instagram.appId,
    redirect_uri: env.instagram.callbackUrl,
    response_type: 'code',
    scope: 'instagram_business_basic',
    state,
  });
  return { url: `${IG_AUTH}?${params.toString()}`, state };
}

/**
 * Exchange the ?code for a short-lived token, swap it for a long-lived one (~60 days), fetch the profile.
 * @returns {Promise<{ platformUserId, username, displayName, avatarUrl, accessToken, tokenExpiresAt }>}
 *   accessToken is PLAIN TEXT here: the controller must encrypt() it before saving.
 */
export async function handleCallback({ code }) {
  if (!code) throw new AppError(400, 'Instagram did not send a login code.', 'BAD_CALLBACK');
  const cleanCode = String(code).replace(/#_$/, ''); // Instagram appends "#_" to the code

  // 1. code -> short-lived token (about 1 hour)
  const shortRes = await callInstagram(() =>
    httpClient.post(
      IG_TOKEN,
      new URLSearchParams({
        client_id: env.instagram.appId,
        client_secret: env.instagram.appSecret,
        grant_type: 'authorization_code',
        redirect_uri: env.instagram.callbackUrl,
        code: cleanCode,
      }),
      { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
    )
  );
  const shortBody = shortRes.data?.data?.[0] ?? shortRes.data; // some API versions wrap the answer in data[0]
  const shortToken = shortBody?.access_token;
  if (!shortToken) throw new AppError(502, 'Instagram did not return an access token.', 'PLATFORM_ERROR');

  // 2. short-lived -> long-lived token (about 60 days)
  const longRes = await callInstagram(() =>
    httpClient.get(`${IG_GRAPH}/access_token`, {
      params: {
        grant_type: 'ig_exchange_token',
        client_secret: env.instagram.appSecret,
        access_token: shortToken,
      },
    })
  );
  const accessToken = longRes.data?.access_token;
  if (!accessToken) throw new AppError(502, 'Instagram did not return a long-lived token.', 'PLATFORM_ERROR');
  const expiresIn = Number(longRes.data?.expires_in) || 60 * 24 * 60 * 60; // seconds; default 60 days

  // 3. the profile of the account that just logged in
  const meRes = await callInstagram(() =>
    httpClient.get(`${IG_GRAPH}/me`, {
      params: { fields: 'user_id,username,name,profile_picture_url', access_token: accessToken },
    })
  );
  const me = meRes.data ?? {};

  return {
    platformUserId: String(me.user_id ?? me.id ?? shortBody.user_id),
    username: me.username,
    displayName: me.name || me.username,
    avatarUrl: me.profile_picture_url,
    accessToken,
    tokenExpiresAt: new Date(Date.now() + expiresIn * 1000),
  };
}

/**
 * Extend a long-lived token for another 60 days (the token must be at least 24 hours old).
 * @returns {Promise<{ accessToken: string, tokenExpiresAt: Date }>} plain-text token: encrypt() before saving
 */
export async function refreshToken(account) {
  const res = await callInstagram(() =>
    httpClient.get(`${IG_GRAPH}/refresh_access_token`, {
      params: { grant_type: 'ig_refresh_token', access_token: decrypt(account.accessToken) },
    })
  );
  const expiresIn = Number(res.data?.expires_in) || 60 * 24 * 60 * 60;
  return { accessToken: res.data.access_token, tokenExpiresAt: new Date(Date.now() + expiresIn * 1000) };
}

/**
 * Fetch the account's latest media.
 * @param {object} account  a LinkedAccount loaded with .select('+accessToken')
 * @returns {Promise<object>} the raw API JSON; instagram.normalizer.js turns it into Posts
 */
export async function fetchPosts(account) {
  const res = await callInstagram(() =>
    httpClient.get(`${IG_GRAPH}/me/media`, {
      params: { fields: MEDIA_FIELDS, limit: 25, access_token: decrypt(account.accessToken) },
    })
  );
  return res.data;
}

/**
 * Run one API call and turn Instagram's own error format into our AppError codes.
 * Errors that httpClient.js already converted (AppError) pass through untouched.
 */
async function callInstagram(call) {
  try {
    return await call();
  } catch (err) {
    if (err instanceof AppError) throw err;

    const apiError = err?.response?.data?.error; // Graph API error object: { message, code, ... }
    const status = err?.response?.status;
    if (apiError?.code === 190 || status === 401) {
      throw new AppError(401, 'Instagram session expired, please reconnect.', 'TOKEN_EXPIRED');
    }
    if ([4, 17, 32, 613].includes(apiError?.code) || status === 429) {
      throw new AppError(429, 'Instagram rate limit reached, try again in a few minutes.', 'RATE_LIMITED');
    }
    if (!err?.response) {
      throw new AppError(503, 'Could not reach Instagram.', 'PLATFORM_UNREACHABLE');
    }
    throw new AppError(502, apiError?.message || 'Instagram returned an error.', 'PLATFORM_ERROR');
  }
}
