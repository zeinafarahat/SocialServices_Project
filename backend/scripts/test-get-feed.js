// OWNER: Zeina (backend core, database & filters)
// DEV ONLY: calls getFeed() directly with different filters and prints what comes back,
// so you can see each filter working. Read-only: it changes nothing in the database.
//
//   cd backend && node scripts/seed-dev-data.js   (once, to create the test data)
//   cd backend && node scripts/test-get-feed.js
//
// Like the seed script, it uses MONGODB_URI from backend/.env unless you pass another one.
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { connectDB } from '../src/config/db.js';
import { LinkedAccount } from '../src/models/LinkedAccount.js';
import { Post } from '../src/models/Post.js';
import { getFeed } from '../src/services/feed.service.js';

if (env.nodeEnv === 'production') {
  console.error('Refusing to run: NODE_ENV is "production". This script is for development databases only.');
  process.exit(1);
}

function printPosts(posts) {
  for (const p of posts) {
    const date = p.createdAt.toISOString().replace('T', ' ').slice(0, 16);
    const text = p.text ? p.text.slice(0, 50) : '(no text)';
    console.log(`     ${date}  ${p.platform.padEnd(8)} ${(p.feeds ?? []).join('+').padEnd(9)} @${p.author.username.padEnd(24)} ${text}`);
  }
}

async function run(title, options) {
  const shown = Object.fromEntries(Object.entries(options).filter(([key]) => key !== 'userId'));
  console.log(`\n▶ ${title}\n  filters: ${JSON.stringify(shown)}`);
  try {
    const { posts, page, limit, total } = await getFeed(options);
    console.log(`  → total ${total} | page ${page} | limit ${limit} | ${posts.length} post(s) on this page`);
    printPosts(posts);
  } catch (err) {
    console.log(`  → ${err.statusCode} ${err.code}: ${err.message}`);
  }
}

/** Collect the stages and index names from an explain() plan, whatever MongoDB version produced it. */
function describePlan(node, found = { stages: [], indexes: [] }) {
  if (!node || typeof node !== 'object') return found;
  if (node.stage) found.stages.push(node.stage);
  if (node.indexName) found.indexes.push(node.indexName);
  for (const child of [node.inputStage, ...(node.inputStages ?? []), node.queryPlan]) describePlan(child, found);
  return found;
}

async function explain(title, query) {
  const result = await Post.find(query).sort({ createdAt: -1, _id: -1 }).limit(20).explain('executionStats');
  const plan = describePlan(result.queryPlanner.winningPlan);
  const stats = result.executionStats;
  console.log(`\n▶ explain: ${title}`);
  console.log(`  index used:  ${plan.indexes.length ? [...new Set(plan.indexes)].join(', ') : 'NONE (full collection scan)'}`);
  console.log(`  plan stages: ${plan.stages.join(' ← ')}`);
  console.log(`  examined ${stats.totalKeysExamined} index keys and ${stats.totalDocsExamined} documents to return ${stats.nReturned}`);
}

async function main() {
  await connectDB(env.mongoUri);
  console.log(`Database "${mongoose.connection.name}" on ${mongoose.connection.host}`);

  const bluesky = await LinkedAccount.findOne({ platformUserId: 'dev-seed-bluesky' }).lean();
  const pixelfed = await LinkedAccount.findOne({ platformUserId: 'dev-seed-pixelfed' }).lean();
  const other = await LinkedAccount.findOne({ platformUserId: 'dev-seed-other-bluesky' }).lean();
  if (!bluesky || !pixelfed || !other) {
    console.error('No seed data found. Run first: node scripts/seed-dev-data.js');
    process.exitCode = 1;
    return;
  }
  const userId = bluesky.userId;

  console.log('\n===== Filters (as Dev Test User) =====');
  await run('No filters: all my posts, newest first (Dev Other User\'s post is NOT here)', { userId });
  await run('feed=home (the Home tab)', { userId, feed: 'home' });
  await run('feed=mine (the My posts tab)', { userId, feed: 'mine' });
  await run('platform=bluesky', { userId, platform: 'bluesky' });
  await run('platform=pixelfed + feed=home', { userId, platform: 'pixelfed', feed: 'home' });
  await run('accountId = my Pixelfed account', { userId, accountId: String(pixelfed._id) });
  await run('author=ZEINA (case-insensitive "contains", handle OR name)', { userId, author: 'ZEINA' });
  await run('author=. (escaped: only usernames with a real dot)', { userId, author: '.' });
  await run('author=nobody', { userId, author: 'nobody' });
  await run('from=2026-12-02 to=2026-12-04 (to includes the 10:00 post on the 4th)', { userId, from: '2026-12-02', to: '2026-12-04' });
  await run('from=2026-12-04 only', { userId, from: '2026-12-04' });
  await run('Combined: platform=bluesky, author=dev, to=2026-12-09', { userId, platform: 'bluesky', author: 'dev', to: '2026-12-09' });
  await run('Pagination: limit=4, page=1', { userId, limit: '4', page: '1' });
  await run('Pagination: limit=4, page=2', { userId, limit: '4', page: '2' });
  await run('Pagination: page past the end', { userId, limit: '4', page: '3' });
  await run('limit=500 is lowered to 50', { userId, limit: '500' });
  await run('Empty values count as "not given"', { userId, platform: '', author: '  ', page: '' });

  console.log('\n===== Someone else\'s account =====');
  await run('accountId = Dev Other User\'s account → nothing', { userId, accountId: String(other._id) });
  await run('Same account, asked for by its real owner → their 1 post', { userId: other.userId, accountId: String(other._id) });

  console.log('\n===== Bad input → 400 INVALID_FILTER =====');
  await run('platform=threads (no longer supported)', { userId, platform: 'threads' });
  await run('feed=everything', { userId, feed: 'everything' });
  await run('from=yesterday', { userId, from: 'yesterday' });
  await run('to=2026-02-30 (no such day)', { userId, to: '2026-02-30' });
  await run('from after to', { userId, from: '2026-12-05', to: '2026-12-01' });
  await run('page=0', { userId, page: '0' });
  await run('limit=abc', { userId, limit: 'abc' });
  await run('page=1.5', { userId, page: '1.5' });
  await run('accountId=123', { userId, accountId: '123' });
  await run('platform given twice (?platform=a&platform=b)', { userId, platform: ['bluesky', 'pixelfed'] });

  console.log('\n===== Which index does MongoDB use? =====');
  const myIds = [bluesky._id, pixelfed._id];
  await explain('the normal feed (my accounts, newest first)', { accountId: { $in: myIds } });
  await explain('Home tab', { accountId: { $in: myIds }, feeds: 'home' });
  await explain('feed + platform filter', { accountId: { $in: myIds }, platform: 'bluesky' });
  await explain('feed + author filter', { accountId: { $in: myIds }, 'author.username': { $regex: 'zeina', $options: 'i' } });
  await explain('feed + date range', {
    accountId: { $in: myIds },
    createdAt: { $gte: new Date('2026-12-02T00:00:00Z'), $lte: new Date('2026-12-04T23:59:59.999Z') },
  });
}

main()
  .catch((err) => {
    console.error('Test script failed:', err);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
