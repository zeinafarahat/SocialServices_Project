// OWNER: Pixelfed integration (replaces the Instagram service)
// Everything that talks to the Pixelfed API lives here: OAuth login, token refresh, fetching posts.
// Always call the API through utils/httpClient.js, and decrypt/encrypt tokens with utils/crypto.js.
//
// Pixelfed is a free, open-source, Instagram-style photo app. It is DECENTRALIZED: there are many servers
// ("instances") such as pixelfed.social, and each account lives on one of them. Its API is compatible
// with Mastodon's, so the same endpoints work on every Pixelfed server.
//
// HOW LOGIN WORKS (standard OAuth 2, like the old Threads/Instagram login):
//   0. The first time someone uses a server, our app REGISTERS itself there (POST /api/v1/apps) and gets a
//      client ID + secret for that server. They are saved in the OAuthApp collection and reused.
//   1. buildAuthUrl()   -> the user is sent to https://<server>/oauth/authorize to log in and approve "read"
//   2. handleCallback() -> ?code -> POST /oauth/token -> access token (+ refresh token)
//                          -> GET /api/v1/accounts/verify_credentials for the profile
//   We never see the password: the user types it on the Pixelfed server's own page.
//
// HOW FETCHING WORKS:
//   GET /api/v1/timelines/home              -> the HOME feed (people the user follows)
//   GET /api/v1/accounts/{id}/statuses      -> the user's OWN posts
import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { httpClient } from '../utils/httpClient.js';
import { decrypt, encrypt } from '../utils/crypto.js';
import { AppError } from '../utils/AppError.js';
import { toPublicHttpsOrigin } from '../utils/publicUrl.js';
import { LinkedAccount } from '../models/LinkedAccount.js';
import { OAuthApp } from '../models/OAuthApp.js';

const PLATFORM = 'Pixelfed'; // passed to httpClient so its error messages say "Pixelfed"
const SCOPES = 'read'; // we only ever READ: no posting, following or deleting
const FEED_LIMIT = 40; // posts per feed per refresh (Mastodon-compatible APIs allow up to 40)
const REFRESH_WHEN_DAYS_LEFT = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

/** "pixelfed.social" / "https://pixelfed.social/" / "@me@pixelfed.social" -> "https://pixelfed.social" */
export function normalizeInstance(input) {
  return toPublicHttpsOrigin(input || env.pixelfed.defaultInstance, { what: 'Pixelfed server', code: 'INVALID_SERVER' });
}

/**
 * Build the login URL on the user's Pixelfed server (registering our app there first if needed).
 * @returns {Promise<{ url: string, state: string, instanceUrl: string }>}
 */
export async function buildAuthUrl(instanceInput) {
  if (!env.pixelfed.callbackUrl) {
    throw new AppError(500, 'Pixelfed login is not configured (PIXELFED_CALLBACK_URL).', 'NOT_CONFIGURED');
  }
  const instanceUrl = normalizeInstance(instanceInput);
  const app = await getOrRegisterApp(instanceUrl);

  const state = crypto.randomBytes(16).toString('hex'); // checked again in the callback (CSRF protection)
  const params = new URLSearchParams({
    client_id: app.clientId,
    redirect_uri: app.redirectUri,
    response_type: 'code',
    scope: SCOPES,
    state,
  });
  return { url: `${instanceUrl}/oauth/authorize?${params}`, state, instanceUrl };
}

/**
 * Exchange the ?code for tokens and load the profile.
 * @returns {Promise<{ platformUserId, username, displayName, avatarUrl, profileUrl, instanceUrl,
 *                     accessToken, refreshToken?, tokenExpiresAt? }>}  tokens are PLAIN TEXT here:
 *   the controller encrypts them before saving.
 */
export async function handleCallback({ code, instanceUrl }) {
  if (!code) throw new AppError(400, 'Pixelfed did not send a login code.', 'BAD_CALLBACK');
  const app = await getOrRegisterApp(instanceUrl);

  let token;
  try {
    token = await requestToken(instanceUrl, {
      grant_type: 'authorization_code',
      code,
      client_id: app.clientId,
      client_secret: app.clientSecret,
      redirect_uri: app.redirectUri,
      scope: SCOPES,
    });
  } catch (err) {
    if (err.code === 'TOKEN_EXPIRED' || err.code === 'PLATFORM_ERROR') {
      throw new AppError(400, 'Pixelfed did not accept the login. Please try again.', 'BAD_CALLBACK');
    }
    throw err;
  }

  const me = await httpClient.get(`${instanceUrl}/api/v1/accounts/verify_credentials`, {
    headers: { Authorization: `Bearer ${token.access_token}` },
    platform: PLATFORM,
  });
  const acct = me.data ?? {};
  if (!acct.id) throw new AppError(502, 'Pixelfed did not return the account profile.', 'PLATFORM_ERROR');

  return {
    platformUserId: String(acct.id),
    username: acct.username || acct.acct,
    displayName: acct.display_name || acct.username,
    avatarUrl: acct.avatar,
    profileUrl: acct.url,
    instanceUrl,
    ...tokenFields(token),
  };
}

/**
 * Fetch the account's HOME feed and OWN posts (in parallel).
 * @param {object} account  a LinkedAccount loaded with .select('+accessToken +refreshToken')
 * @returns {Promise<{ home: Array<object>, own: Array<object> }>} raw API JSON (arrays of statuses);
 *   pixelfed.normalizer.js turns it into Posts
 */
export async function fetchPosts(account) {
  const token = await accessTokenFor(account);
  const headers = { Authorization: `Bearer ${token}` };
  const server = account.instanceUrl;

  const [home, own] = await Promise.all([
    httpClient.get(`${server}/api/v1/timelines/home`, { params: { limit: FEED_LIMIT }, headers, platform: PLATFORM }),
    httpClient.get(`${server}/api/v1/accounts/${encodeURIComponent(account.platformUserId)}/statuses`, {
      params: { limit: FEED_LIMIT, exclude_replies: true },
      headers,
      platform: PLATFORM,
    }),
  ]);
  return { home: home.data, own: own.data };
}

// ---------------------------------------------------------------------------------------------

/** Our client ID/secret on this server: from the database, or registered now (POST /api/v1/apps). */
async function getOrRegisterApp(instanceUrl) {
  const redirectUri = env.pixelfed.callbackUrl;
  const key = { platform: 'pixelfed', instanceUrl, redirectUri };

  const saved = await OAuthApp.findOne(key).select('+clientSecret').lean();
  if (saved) return { clientId: saved.clientId, clientSecret: decrypt(saved.clientSecret), redirectUri };

  let registered;
  try {
    registered = await httpClient.post(
      `${instanceUrl}/api/v1/apps`,
      { client_name: env.appName, redirect_uris: redirectUri, scopes: SCOPES, website: env.frontendUrl },
      { platform: PLATFORM }
    );
  } catch (err) {
    if (err.code === 'PLATFORM_ERROR' && err.httpStatus === 404) {
      throw new AppError(400, `${new URL(instanceUrl).host} does not look like a Pixelfed server.`, 'INVALID_SERVER');
    }
    throw err;
  }
  const { client_id: clientId, client_secret: clientSecret } = registered.data ?? {};
  if (!clientId || !clientSecret) {
    throw new AppError(502, `${new URL(instanceUrl).host} did not let our app register for login.`, 'PLATFORM_ERROR');
  }

  try {
    await OAuthApp.create({ ...key, clientId, clientSecret: encrypt(clientSecret), scopes: SCOPES });
  } catch (err) {
    // Two logins registered at the same moment: keep the one that was saved first.
    if (err?.code === 11000) return getOrRegisterApp(instanceUrl);
    throw err;
  }
  return { clientId, clientSecret, redirectUri };
}

/** POST /oauth/token (form-encoded, as OAuth 2 requires). */
async function requestToken(instanceUrl, fields) {
  const res = await httpClient.post(`${instanceUrl}/oauth/token`, new URLSearchParams(fields), { platform: PLATFORM });
  if (!res.data?.access_token) throw new AppError(502, 'Pixelfed did not return an access token.', 'PLATFORM_ERROR');
  return res.data;
}

/** Pixelfed (Laravel Passport) sends expires_in + refresh_token; Mastodon-style servers may send neither. */
function tokenFields(token) {
  const seconds = Number(token.expires_in);
  return {
    accessToken: token.access_token,
    refreshToken: token.refresh_token || undefined,
    tokenExpiresAt: Number.isFinite(seconds) && seconds > 0 ? new Date(Date.now() + seconds * 1000) : undefined,
  };
}

/** The decrypted access token; if it expires within a week (and we have a refresh token) renew it first. */
async function accessTokenFor(account) {
  const token = decrypt(account.accessToken);
  if (!account.tokenExpiresAt || !account.refreshToken) return token;

  const msLeft = new Date(account.tokenExpiresAt).getTime() - Date.now();
  if (msLeft > REFRESH_WHEN_DAYS_LEFT * DAY_MS) return token;

  try {
    const app = await getOrRegisterApp(account.instanceUrl);
    const fresh = tokenFields(
      await requestToken(account.instanceUrl, {
        grant_type: 'refresh_token',
        refresh_token: decrypt(account.refreshToken),
        client_id: app.clientId,
        client_secret: app.clientSecret,
        scope: SCOPES,
      })
    );
    const $set = { accessToken: encrypt(fresh.accessToken), tokenExpiresAt: fresh.tokenExpiresAt };
    if (fresh.refreshToken) $set.refreshToken = encrypt(fresh.refreshToken);
    await LinkedAccount.updateOne({ _id: account._id }, { $set });
    return fresh.accessToken;
  } catch (err) {
    // Not fatal while the old token still works; if it has already expired, the fetch reports TOKEN_EXPIRED.
    console.warn(`[pixelfed] could not refresh the token: ${err.message}`);
    return token;
  }
}
