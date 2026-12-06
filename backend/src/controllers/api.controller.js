// Controllers are thin: read the request, call a service, send the response.
// OWNERS: health -> Member 3, me -> Member 4, posts + refresh -> Member 3.
import { isDbConnected } from '../config/db.js';
import { notImplemented } from '../utils/AppError.js';
import * as feedService from '../services/feed.service.js';

// GET /api/health: quick check that the server and database are up. Works already.
export function health(_req, res) {
  res.json({ status: 'ok', database: isDbConnected() ? 'connected' : 'disconnected' });
}

// GET /api/me (Member 4): the logged-in user and their linked accounts (never tokens).
export async function me(req, res) {
  // TODO: User.findById(req.session.userId) + LinkedAccount.find({ userId })
  //       res.json({ user, accounts })
  throw notImplemented('current user', 'Member 4');
}

// GET /api/posts?platform=&accountId=&author=&from=&to=&page=&limit= (Member 3)
export async function getPosts(req, res) {
  // TODO: const result = await feedService.getFeed({ userId: req.session.userId, ...req.query });
  //       res.json(result)
  throw notImplemented('get posts', 'Member 3');
}

// POST /api/feed/refresh (Member 3)
// Always answers 200 with a summary, even when one platform failed: the failures are listed in
// `errors` so the UI can show them while still displaying the posts that did arrive.
export async function refresh(req, res) {
  const result = await feedService.refreshFeed(req.session.userId);
  res.json(result); // { inserted, updated, errors: [{ platform, code, message }] }
}
