// Controllers are thin: read the request, call a service, send the response.
// OWNERS: health -> Member 3, me -> Member 4, posts + refresh -> Member 3.
import { isDbConnected } from '../config/db.js';
import { AppError } from '../utils/AppError.js';
import * as feedService from '../services/feed.service.js';
import { User } from '../models/User.js';
import { LinkedAccount } from '../models/LinkedAccount.js';

// GET /api/health: quick check that the server and database are up. Works already.
export function health(_req, res) {
  res.json({ status: 'ok', database: isDbConnected() ? 'connected' : 'disconnected' });
}

// GET /api/me (Member 4): the logged-in user and their linked accounts (never tokens).
export async function me(req, res) {
  const user = await User.findById(req.session.userId)
    .select('displayName avatarUrl')
    .lean();

  // A stale session should behave like a logged-out browser, not leak a confusing 500.
  if (!user) {
    req.session.destroy(() => {});
    throw new AppError(401, 'Please log in first.', 'NOT_LOGGED_IN');
  }

  const accounts = await LinkedAccount.find({ userId: user._id })
    .select('platform username displayName avatarUrl profileUrl instanceUrl needsReconnect lastSyncedAt')
    .sort({ platform: 1 })
    .lean();

  res.json({ user, accounts });
}

// GET /api/posts?feed=&platform=&accountId=&author=&from=&to=&page=&limit= (Member 3)
// feed=home -> the home timelines, feed=mine -> the user's own posts, nothing -> both.
// Only the known filters are passed on; checking them is the service's job (bad input → 400 INVALID_FILTER).
export async function getPosts(req, res) {
  const { feed, platform, accountId, author, from, to, page, limit } = req.query;
  const result = await feedService.getFeed({
    userId: req.session.userId, // from the login session, never from the URL
    feed, platform, accountId, author, from, to, page, limit,
  });
  res.json(result); // { posts, page, limit, total }
}

// POST /api/feed/refresh (Member 3)
// Always answers 200 with a summary, even when one platform failed: the failures are listed in
// `errors` so the UI can show them while still displaying the posts that did arrive.
export async function refresh(req, res) {
  const result = await feedService.refreshFeed(req.session.userId);
  res.json(result); // { inserted, updated, errors: [{ platform, code, message }] }
}

// DELETE /api/accounts/:id (Member 3)
// Disconnect one linked account: removes it, its saved tokens and its saved posts.
// The user stays logged in (they can connect it again, or keep using their other account).
export async function disconnectAccount(req, res) {
  const result = await feedService.disconnectAccount(req.session.userId, req.params.id);
  res.json(result); // { ok: true, removedPosts }
}
