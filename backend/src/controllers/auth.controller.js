// Controllers are thin: read the request, call a service, send the response.
// OWNERS: Threads routes -> Rawan, Instagram routes -> Member 2, logout -> Member 4.
import { AppError } from '../utils/AppError.js';
import { env } from '../config/env.js';
import { encrypt } from '../utils/crypto.js';
import { User } from '../models/User.js';
import { LinkedAccount } from '../models/LinkedAccount.js';
import * as instagramService from '../services/instagram.service.js';
import * as threadsService from '../services/threads.service.js';

// ---- Threads (Rawan) ----
export async function threadsLogin(req, res) {
  const { url, state } = threadsService.buildAuthUrl();
  req.session.threadsState = state; // checked in the callback
  res.redirect(url);
}

export async function threadsCallback(req, res) {
  const { code, state, error } = req.query;

  // The user pressed "Cancel" on Threads' page.
  if (error) return res.redirect(`${env.frontendUrl}/?error=threads_denied`);

  const expectedState = req.session.threadsState;
  delete req.session.threadsState; // one use only
  if (!expectedState || state !== expectedState) {
    throw new AppError(400, 'Threads login could not be verified. Please try again.', 'BAD_STATE');
  }

  const profile = await threadsService.handleCallback({ code });

  // Which of our users does this Threads account belong to? (same rules as Instagram)
  const existing = await LinkedAccount.findOne({ platform: 'threads', platformUserId: profile.platformUserId });
  let userId = req.session.userId || existing?.userId;
  if (!userId) {
    const user = await User.create({ displayName: profile.displayName, avatarUrl: profile.avatarUrl });
    userId = user._id;
  }

  // Save (or refresh) the linked account. The token is stored ENCRYPTED.
  await LinkedAccount.findOneAndUpdate(
    { platform: 'threads', platformUserId: profile.platformUserId },
    {
      $set: {
        userId,
        username: profile.username,
        displayName: profile.displayName,
        avatarUrl: profile.avatarUrl,
        accessToken: encrypt(profile.accessToken),
        tokenExpiresAt: profile.tokenExpiresAt,
        needsReconnect: false,
      },
    },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
  );

  req.session.userId = String(userId);
  res.redirect(env.frontendUrl);
}

// ---- Instagram (Member 2) ----
export async function instagramLogin(req, res) {
  const { url, state } = instagramService.buildAuthUrl();
  req.session.instagramState = state; // checked in the callback
  res.redirect(url);
}

export async function instagramCallback(req, res) {
  const { code, state, error } = req.query;

  // The user pressed "Cancel" on Instagram's page.
  if (error) return res.redirect(`${env.frontendUrl}/?error=instagram_denied`);

  const expectedState = req.session.instagramState;
  delete req.session.instagramState; // one use only
  if (!expectedState || state !== expectedState) {
    throw new AppError(400, 'Instagram login could not be verified. Please try again.', 'BAD_STATE');
  }

  const profile = await instagramService.handleCallback({ code });

  // Which of our users does this Instagram account belong to?
  //  1. someone is already logged in (e.g. with Threads): link Instagram to that user
  //  2. this Instagram account was linked before: log in as its owner
  //  3. otherwise: create a new user
  const existing = await LinkedAccount.findOne({ platform: 'instagram', platformUserId: profile.platformUserId });
  let userId = req.session.userId || existing?.userId;
  if (!userId) {
    const user = await User.create({ displayName: profile.displayName, avatarUrl: profile.avatarUrl });
    userId = user._id;
  }

  // Save (or refresh) the linked account. The token is stored ENCRYPTED.
  await LinkedAccount.findOneAndUpdate(
    { platform: 'instagram', platformUserId: profile.platformUserId },
    {
      $set: {
        userId,
        username: profile.username,
        displayName: profile.displayName,
        avatarUrl: profile.avatarUrl,
        accessToken: encrypt(profile.accessToken),
        tokenExpiresAt: profile.tokenExpiresAt,
        needsReconnect: false,
      },
    },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
  );

  req.session.userId = String(userId);
  res.redirect(env.frontendUrl);
}

// ---- Session (Member 4) ----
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
