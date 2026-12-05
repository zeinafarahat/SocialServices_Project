// OWNER: Member 3 (backend core & database)
// The heart of the app: syncs posts from both platforms into MongoDB and reads the combined feed back.
//
// Data flow on refresh:
//   platform API --(x.service / instagram.service)--> raw JSON
//     --(normalizers)--> shared Post objects --(upsertPosts)--> MongoDB
//   The feed endpoint then reads from MongoDB only, sorted by createdAt.
import { notImplemented } from '../utils/AppError.js';

/**
 * Refresh every account the user has linked, IN PARALLEL.
 * One platform failing must not stop the other: use Promise.allSettled.
 * @returns {Promise<{ inserted: number, updated: number, errors: Array<{ platform: string, message: string }> }>}
 */
export async function refreshFeed(userId) {
  // TODO (Member 3, Sun 6 Dec):
  // 1. accounts = LinkedAccount.find({ userId }).select('+accessToken +refreshToken')
  // 2. for each account: raw = service.fetchPosts(account); posts = normalizer(raw, account)
  // 3. Promise.allSettled over the accounts; collect rejected ones into `errors`
  // 4. upsertPosts(posts) for each fulfilled one; update account.lastSyncedAt / lastSinceId
  throw notImplemented('feed refresh', 'Member 3');
}

/**
 * Insert new posts and update existing ones without ever creating duplicates.
 * @returns {Promise<{ inserted: number, updated: number }>}
 */
export async function upsertPosts(posts) {
  // TODO (Member 3, Sun 6 Dec): Post.bulkWrite(posts.map(p => ({ updateOne: {
  //   filter: { platform: p.platform, platformPostId: p.platformPostId },
  //   update: { $set: { text, media, permalink, author, lastFetchedAt: new Date() },
  //             $setOnInsert: { accountId, createdAt, firstSeenAt: new Date() } },
  //   upsert: true } })))
  // result.upsertedCount = inserted, result.modifiedCount = updated
  throw notImplemented('post upsert', 'Member 3');
}

/**
 * Read the combined feed from MongoDB with optional filters.
 * @param {{ userId, platform?, accountId?, author?, from?, to?, page?, limit? }} options
 * @returns {Promise<{ posts: Array<object>, page: number, limit: number, total: number }>}
 */
export async function getFeed(options) {
  // TODO (Member 3, Mon 7 Dec): build a query from the filters, restrict to the user's accounts,
  // sort({ createdAt: -1 }), skip/limit for pagination, countDocuments for total.
  throw notImplemented('feed query', 'Member 3');
}
