// Controllers are thin: read the request, call a service, send the response.
// OWNERS: Threads routes -> Rawan, Instagram routes -> Member 2, logout -> Member 4.
import { notImplemented, AppError } from '../utils/AppError.js';
import { env } from '../config/env.js';
import { encrypt } from '../utils/crypto.js';
import { User } from '../models/User.js';
import { LinkedAccount } from '../models/LinkedAccount.js';
import * as instagramService from '../services/instagram.service.js';

// ---- Threads (Rawan) ----
export async function threadsLogin(req, res) {
  // TODO: const { url, state } = threadsService.buildAuthUrl();
  //       save state in req.session, then res.redirect(url)
  throw notImplemented('Threads login', 'Rawan');
}

export async function threadsCallback(req, res) {
  // TODO: check req.query.state matches the session, call threadsService.handleCallback,
  //       create/find the User, upsert the LinkedAccount (encrypted tokens),
  //       set req.session.userId, then res.redirect(env.frontendUrl)
  throw notImplemented('Threads callback', 'Rawan');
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
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  req.session.userId = String(userId);
  res.redirect(env.frontendUrl);
}

// ---- Session (Member 4) ----
export async function logout(req, res) {
  // TODO: req.session.destroy(), clear the cookie, res.json({ ok: true })
  throw notImplemented('logout', 'Member 4');
}
