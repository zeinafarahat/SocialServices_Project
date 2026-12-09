// Controllers are thin: read the request, call a service, send the response.
// The login flows for Bluesky and Pixelfed, plus logout.
import { AppError } from '../utils/AppError.js';
import { env } from '../config/env.js';
import { encrypt } from '../utils/crypto.js';
import { User } from '../models/User.js';
import { LinkedAccount } from '../models/LinkedAccount.js';
import * as blueskyService from '../services/bluesky.service.js';
import * as pixelfedService from '../services/pixelfed.service.js';

// ---- Bluesky: POST /auth/bluesky/login  { identifier, appPassword }  (JSON, from our login form) ----
export async function blueskyLogin(req, res) {
  // Only accept JSON. A malicious website cannot send a JSON body to us with the user's cookie
  // without the browser asking our server first (CORS), so this also blocks cross-site form tricks.
  if (!req.is('application/json')) {
    throw new AppError(415, 'Send the Bluesky login as JSON.', 'BAD_REQUEST');
  }
  const { identifier, appPassword } = req.body ?? {};
  const profile = await blueskyService.login({ identifier, appPassword });
  const account = await linkAccount(req, 'bluesky', profile);
  res.json({ ok: true, account: { _id: account._id, platform: 'bluesky', username: account.username } });
}

// ---- Pixelfed: GET /auth/pixelfed/login?instance=pixelfed.social -> redirect to that server's login page ----
export async function pixelfedLogin(req, res) {
  try {
    const { url, state, instanceUrl } = await pixelfedService.buildAuthUrl(req.query.instance);
    req.session.pixelfedLogin = { state, instanceUrl }; // checked in the callback
    res.redirect(url);
  } catch (err) {
    redirectWithError(res, 'pixelfed_failed', err);
  }
}

// ---- Pixelfed: GET /auth/pixelfed/callback?code&state  (the server sends the user back here) ----
export async function pixelfedCallback(req, res) {
  const { code, state, error } = req.query;
  const pending = req.session.pixelfedLogin;
  delete req.session.pixelfedLogin; // one use only

  // The user pressed "Cancel"/"Deny" on the Pixelfed page.
  if (error) return res.redirect(`${env.frontendUrl}/?error=pixelfed_denied`);

  try {
    if (!pending?.state || state !== pending.state) {
      throw new AppError(400, 'Pixelfed login could not be verified. Please try again.', 'BAD_STATE');
    }
    const profile = await pixelfedService.handleCallback({ code, instanceUrl: pending.instanceUrl });
    await linkAccount(req, 'pixelfed', profile);
    res.redirect(env.frontendUrl);
  } catch (err) {
    redirectWithError(res, 'pixelfed_failed', err);
  }
}

// ---- Session ----
export async function logout(req, res) {
  // Destroying an already-empty session is still a successful logout.
  if (!req.session) {
    res.clearCookie('smi.sid');
    return res.json({ ok: true });
  }

  await new Promise((resolve, reject) => {
    req.session.destroy((err) => (err ? reject(err) : resolve()));
  });
  res.clearCookie('smi.sid');
  res.json({ ok: true });
}

// ---------------------------------------------------------------------------------------------

/**
 * Save the connected account and log the browser in. Which of our users does it belong to?
 *   1. someone is already logged in in this browser -> add the account to THAT user ("Connect Pixelfed")
 *   2. this account was connected before            -> log in as its owner
 *   3. otherwise                                    -> create a new user
 * Tokens are stored ENCRYPTED.
 */
async function linkAccount(req, platform, profile) {
  const key = { platform, instanceUrl: profile.instanceUrl, platformUserId: profile.platformUserId };
  const existing = await LinkedAccount.findOne(key).select('userId').lean();

  let userId = req.session.userId;
  if (userId && !(await User.exists({ _id: userId }))) userId = undefined; // stale session (user deleted)
  userId = userId || existing?.userId;
  if (!userId) {
    const user = await User.create({ displayName: profile.displayName || profile.username, avatarUrl: profile.avatarUrl });
    userId = user._id;
  }

  const $set = {
    userId,
    username: profile.username,
    displayName: profile.displayName,
    avatarUrl: profile.avatarUrl,
    profileUrl: profile.profileUrl,
    accessToken: encrypt(profile.accessToken),
    needsReconnect: false,
  };
  const $unset = {};
  if (profile.refreshToken) $set.refreshToken = encrypt(profile.refreshToken);
  else $unset.refreshToken = '';
  if (profile.tokenExpiresAt) $set.tokenExpiresAt = profile.tokenExpiresAt;
  else $unset.tokenExpiresAt = '';

  const account = await LinkedAccount.findOneAndUpdate(
    key,
    Object.keys($unset).length ? { $set, $unset } : { $set },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
  );

  await startSession(req, userId);
  return account;
}

/** Log the browser in as userId. A NEW login gets a brand-new session ID (prevents "session fixation"). */
async function startSession(req, userId) {
  const id = String(userId);
  if (req.session.userId === id) return;
  if (!req.session.userId) {
    await new Promise((resolve, reject) => req.session.regenerate((err) => (err ? reject(err) : resolve())));
  }
  req.session.userId = id;
}

/** For browser redirects (OAuth): go back to the frontend with a short, safe reason instead of showing raw JSON. */
function redirectWithError(res, kind, err) {
  if (!(err instanceof AppError) || err.statusCode >= 500) console.error(`[auth] ${kind}:`, err);
  const reason = err?.expose ? err.message : 'Something went wrong while connecting. Please try again.';
  const params = new URLSearchParams({ error: kind, reason });
  res.redirect(`${env.frontendUrl}/?${params}`);
}
