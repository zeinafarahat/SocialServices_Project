// OWNER: Bluesky integration (replaces the Threads service)
// Everything that talks to the Bluesky API (the "AT Protocol") lives here: login, token refresh, fetching posts.
// Always call the API through utils/httpClient.js, and decrypt/encrypt tokens with utils/crypto.js.
//
// HOW LOGIN WORKS (an "app password", Bluesky's own recommended way for third-party apps):
//   The user creates an app password in Bluesky (Settings > Privacy and security > App passwords),
//   e.g. "abcd-efgh-ijkl-mnop", and types it in our login form with their handle.
//   1. resolve the handle to a DID: "zeina.bsky.social" -> "did:plc:abc..." (the account's permanent ID)
//   2. read the DID document to find the account's PDS (Personal Data Server): the server holding the account
//   3. POST com.atproto.server.createSession on that PDS -> accessJwt (~2 hours) + refreshJwt (~2 months)
//   We NEVER store the app password: only the two tokens, encrypted. The user can revoke the app password
//   in Bluesky at any time, which logs our app out.
//
// HOW FETCHING WORKS: with the access token, on the user's PDS:
//   app.bsky.feed.getTimeline    -> the HOME feed (people the user follows)
//   app.bsky.feed.getAuthorFeed  -> the user's OWN posts
//   When the access token is about to expire we first swap the refresh token for a new pair (refreshSession).
import { env } from '../config/env.js';
import { httpClient } from '../utils/httpClient.js';
import { decrypt, encrypt } from '../utils/crypto.js';
import { AppError } from '../utils/AppError.js';
import { assertPublicHttpsUrl } from '../utils/publicUrl.js';
import { LinkedAccount } from '../models/LinkedAccount.js';

const PLATFORM = 'Bluesky'; // passed to httpClient so its error messages say "Bluesky"
const FEED_LIMIT = 50; // posts per feed per refresh (the API allows up to 100)
const REFRESH_WHEN_MS_LEFT = 5 * 60 * 1000; // renew the access token when less than 5 minutes are left
const FALLBACK_TOKEN_LIFETIME_MS = 60 * 60 * 1000;

const DID = /^did:(plc:[a-z2-7]{24}|web:[a-z0-9.-]+)$/;
const HANDLE = /^(?=.{3,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$/;
// App passwords always look like this. Refusing anything else stops people typing their MAIN password.
const APP_PASSWORD = /^[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}$/i;

const xrpc = (server, method) => `${server}/xrpc/${method}`;
const loginError = (message) => new AppError(400, message, 'INVALID_LOGIN');

/**
 * Log in with a handle (or DID) and an app password.
 * @returns {Promise<{ platformUserId, username, displayName, avatarUrl, profileUrl, instanceUrl,
 *                     accessToken, refreshToken, tokenExpiresAt }>}  tokens are PLAIN TEXT here:
 *   the controller encrypts them before saving.
 */
export async function login({ identifier, appPassword } = {}) {
  const id = cleanIdentifier(identifier);
  const password = String(appPassword ?? '').trim();
  if (!APP_PASSWORD.test(password)) {
    throw loginError(
      'Please use a Bluesky APP password (it looks like xxxx-xxxx-xxxx-xxxx), not your main password. ' +
        'Create one in Bluesky: Settings > Privacy and security > App passwords.'
    );
  }

  const did = DID.test(id) ? id : await resolveHandle(id);
  const pds = await findPds(did);

  let session;
  try {
    const res = await httpClient.post(
      xrpc(pds, 'com.atproto.server.createSession'),
      { identifier: did, password },
      { platform: PLATFORM }
    );
    session = res.data;
  } catch (err) {
    // A 401 from createSession means wrong handle/password, not an expired login.
    if (err.code === 'TOKEN_EXPIRED' || err.apiError?.name === 'AuthenticationRequired') {
      throw new AppError(401, 'That handle and app password do not match. Check them and try again.', 'INVALID_LOGIN');
    }
    throw err;
  }
  if (!session?.accessJwt || !session?.refreshJwt) {
    throw new AppError(502, 'Bluesky did not return a login session.', 'PLATFORM_ERROR');
  }
  if (session.active === false) {
    throw loginError(`This Bluesky account is ${session.status || 'not active'}, so it cannot be connected.`);
  }

  const profile = await getProfile(pds, session.accessJwt, session.did);
  const handle = profile.handle || session.handle;
  return {
    platformUserId: session.did,
    username: handle,
    displayName: profile.displayName || handle,
    avatarUrl: profile.avatar,
    profileUrl: `https://bsky.app/profile/${handle}`,
    instanceUrl: pds,
    accessToken: session.accessJwt,
    refreshToken: session.refreshJwt,
    tokenExpiresAt: jwtExpiry(session.accessJwt),
  };
}

/**
 * Fetch the account's HOME feed and OWN posts (in parallel).
 * @param {object} account  a LinkedAccount loaded with .select('+accessToken +refreshToken')
 * @returns {Promise<{ home: object, own: object }>} the raw API JSON; bluesky.normalizer.js turns it into Posts
 */
export async function fetchPosts(account) {
  const token = await accessTokenFor(account);
  const headers = { Authorization: `Bearer ${token}` };
  const pds = account.instanceUrl;

  const [home, own] = await Promise.all([
    httpClient.get(xrpc(pds, 'app.bsky.feed.getTimeline'), {
      params: { limit: FEED_LIMIT },
      headers,
      platform: PLATFORM,
    }),
    httpClient.get(xrpc(pds, 'app.bsky.feed.getAuthorFeed'), {
      // posts_and_author_threads = their posts, plus their replies inside their own threads (no other replies)
      params: { actor: account.platformUserId, limit: FEED_LIMIT, filter: 'posts_and_author_threads' },
      headers,
      platform: PLATFORM,
    }),
  ]);
  return { home: home.data, own: own.data };
}

// ---------------------------------------------------------------------------------------------

/** "@Zeina.bsky.social " -> "zeina.bsky.social"; a bare name like "zeina" -> "zeina.bsky.social". */
function cleanIdentifier(identifier) {
  let id = String(identifier ?? '').trim().replace(/^@/, '').toLowerCase();
  if (!id) throw loginError('Please enter your Bluesky handle, e.g. zeina.bsky.social.');
  if (DID.test(id)) return id;
  if (!id.includes('.')) id = `${id}.bsky.social`;
  if (!HANDLE.test(id)) throw loginError(`"${identifier}" is not a valid Bluesky handle (e.g. zeina.bsky.social).`);
  return id;
}

async function resolveHandle(handle) {
  try {
    const res = await httpClient.get(xrpc(env.bluesky.appViewUrl, 'com.atproto.identity.resolveHandle'), {
      params: { handle },
      platform: PLATFORM,
    });
    if (DID.test(res.data?.did ?? '')) return res.data.did;
  } catch (err) {
    if (err.code !== 'PLATFORM_ERROR') throw err; // network problems etc. are reported as they are
  }
  throw loginError(`We could not find the Bluesky account "${handle}". Check the spelling.`);
}

/** Read the DID document and return the account's PDS address (https://...). */
async function findPds(did) {
  const url = did.startsWith('did:plc:')
    ? `${env.bluesky.plcDirectoryUrl}/${did}`
    : `https://${did.slice('did:web:'.length)}/.well-known/did.json`;
  if (did.startsWith('did:web:')) assertPublicHttpsUrl(url, { what: 'Bluesky identity server', code: 'INVALID_LOGIN' });

  const res = await httpClient.get(url, { platform: PLATFORM });
  const services = Array.isArray(res.data?.service) ? res.data.service : [];
  const pds = services.find((s) => String(s?.id).endsWith('#atproto_pds'))?.serviceEndpoint;
  if (typeof pds !== 'string') throw loginError('This Bluesky account has no server (PDS) we can log in to.');
  // The address comes from data the account owner controls, so it gets the same public-https check.
  return assertPublicHttpsUrl(pds.replace(/\/+$/, ''), { what: 'Bluesky server', code: 'INVALID_LOGIN' }).origin;
}

async function getProfile(pds, accessJwt, did) {
  try {
    const res = await httpClient.get(xrpc(pds, 'app.bsky.actor.getProfile'), {
      params: { actor: did },
      headers: { Authorization: `Bearer ${accessJwt}` },
      platform: PLATFORM,
    });
    return res.data ?? {};
  } catch (err) {
    console.warn(`[bluesky] could not load the profile: ${err.message}`);
    return {}; // the login still works; the handle is used as the name
  }
}

/** The decrypted access token; if it expires within 5 minutes, first get a new pair and save it. */
async function accessTokenFor(account) {
  const expiresAt = account.tokenExpiresAt ? new Date(account.tokenExpiresAt).getTime() : 0;
  if (expiresAt - Date.now() > REFRESH_WHEN_MS_LEFT) return decrypt(account.accessToken);

  if (!account.refreshToken) {
    throw new AppError(401, 'Your Bluesky login has expired, please reconnect', 'TOKEN_EXPIRED');
  }
  // refreshSession is authorized with the REFRESH token. It returns a new access AND refresh token
  // (the old refresh token stops working), so both are saved right away.
  const res = await httpClient.post(xrpc(account.instanceUrl, 'com.atproto.server.refreshSession'), null, {
    headers: { Authorization: `Bearer ${decrypt(account.refreshToken)}` },
    platform: PLATFORM,
  });
  const { accessJwt, refreshJwt } = res.data ?? {};
  if (!accessJwt || !refreshJwt) throw new AppError(502, 'Bluesky did not return a refreshed login.', 'PLATFORM_ERROR');

  const tokenExpiresAt = jwtExpiry(accessJwt);
  await LinkedAccount.updateOne(
    { _id: account._id },
    { $set: { accessToken: encrypt(accessJwt), refreshToken: encrypt(refreshJwt), tokenExpiresAt } }
  );
  return accessJwt;
}

/** A JWT's middle part is base64 JSON with `exp` (seconds). We only READ it to know when to refresh. */
function jwtExpiry(jwt) {
  try {
    const payload = JSON.parse(Buffer.from(String(jwt).split('.')[1], 'base64url').toString('utf8'));
    if (Number.isFinite(payload.exp)) return new Date(payload.exp * 1000);
  } catch {
    // not a readable JWT: fall through
  }
  return new Date(Date.now() + FALLBACK_TOKEN_LIFETIME_MS);
}
