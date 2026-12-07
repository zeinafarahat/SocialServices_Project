// OWNER: Zeina (backend core, database & filters)
// DEV ONLY: fills the database with test data so GET /api/posts and its filters can be tried
// without logging in to Threads or Instagram.
//
//   cd backend && node scripts/seed-dev-data.js
//
// It creates (or reuses, if it already ran):
//   - "Dev Test User" with one Threads and one Instagram LinkedAccount (dummy tokens, they cannot call any API)
//   - the 6 posts from docs/mock-posts.json, attached to those two accounts
//   - "Dev Other User" with one Threads account and one post, to prove users never see each other's posts
//
// Safe to run again: posts are saved with upsertPosts (the same no-duplicates logic as a refresh).
// Seed posts get IDs starting with "seed-", so they can never overwrite a real platform post.
// It uses MONGODB_URI from backend/.env; to use another database for one run:
//   MONGODB_URI=mongodb://127.0.0.1:27017/smi_dev node scripts/seed-dev-data.js
import { readFile } from 'node:fs/promises';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { connectDB } from '../src/config/db.js';
import { User } from '../src/models/User.js';
import { LinkedAccount } from '../src/models/LinkedAccount.js';
import { upsertPosts } from '../src/services/feed.service.js';

const DUMMY_TOKEN = 'dev-seed-dummy-token-not-real';

if (env.nodeEnv === 'production') {
  console.error('Refusing to run: NODE_ENV is "production". This script is for development databases only.');
  process.exit(1);
}
if (!env.mongoUri) {
  console.error('MONGODB_URI is not set (backend/.env).');
  process.exit(1);
}

/** Find the seed account (by its fixed platformUserId) or create it, together with its user if needed. */
async function seedAccount({ userId, platform, platformUserId, username, displayName, avatarUrl }) {
  return LinkedAccount.findOneAndUpdate(
    { platform, platformUserId },
    {
      $set: { userId, username, displayName, avatarUrl },
      $setOnInsert: { accessToken: DUMMY_TOKEN },
    },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
  );
}

/** Reuse the user that owns an existing seed account, or create a new one. */
async function seedUser(platformUserId, displayName) {
  const existing = await LinkedAccount.findOne({ platformUserId }).lean();
  if (existing) return existing.userId;
  const user = await User.create({ displayName });
  return user._id;
}

async function main() {
  await connectDB(env.mongoUri);
  console.log(`Seeding database "${mongoose.connection.name}" on ${mongoose.connection.host}`);

  // --- the main test user and their two accounts ---
  const userId = await seedUser('dev-seed-threads', 'Dev Test User');
  const threadsAccount = await seedAccount({
    userId, platform: 'threads', platformUserId: 'dev-seed-threads',
    username: 'zeina_dev', displayName: 'Zeina', avatarUrl: 'https://i.pravatar.cc/100?img=47',
  });
  const instagramAccount = await seedAccount({
    userId, platform: 'instagram', platformUserId: 'dev-seed-instagram',
    username: 'zeina.creates', displayName: 'Zeina', avatarUrl: 'https://i.pravatar.cc/100?img=47',
  });
  const accountFor = { threads: threadsAccount, instagram: instagramAccount };

  // --- the mock posts, mapped to those accounts ---
  const mock = JSON.parse(await readFile(new URL('../../docs/mock-posts.json', import.meta.url), 'utf8'));
  const posts = mock.posts.map(({ _id, accountId, ...post }) => ({
    ...post,
    platformPostId: `seed-${post.platformPostId}`,
    accountId: accountFor[post.platform]._id,
    createdAt: new Date(post.createdAt),
  }));
  const result = await upsertPosts(posts);

  // --- a second user, whose post must NEVER show up in the first user's feed ---
  const otherUserId = await seedUser('dev-seed-other-threads', 'Dev Other User');
  const otherAccount = await seedAccount({
    userId: otherUserId, platform: 'threads', platformUserId: 'dev-seed-other-threads',
    username: 'someone_else', displayName: 'Someone Else',
  });
  const otherResult = await upsertPosts([{
    platform: 'threads',
    platformPostId: 'seed-other-1',
    accountId: otherAccount._id,
    author: { id: 'dev-seed-other-threads', username: 'someone_else', name: 'Someone Else' },
    text: 'A post from ANOTHER user. It must never appear in Dev Test User\'s feed.',
    media: [],
    permalink: 'https://www.threads.com/@someone_else/post/OTHER1',
    createdAt: new Date('2026-12-03T12:00:00Z'),
  }]);

  console.log(`Posts: ${result.inserted + otherResult.inserted} inserted, ${result.updated + otherResult.updated} already there (updated)`);
  console.log('\nDev Test User');
  console.log(`  userId              ${userId}`);
  console.log(`  Threads accountId   ${threadsAccount._id}  (@${threadsAccount.username})`);
  console.log(`  Instagram accountId ${instagramAccount._id}  (@${instagramAccount.username})`);
  console.log('Dev Other User');
  console.log(`  userId              ${otherUserId}`);
  console.log(`  Threads accountId   ${otherAccount._id}  (@${otherAccount.username})`);
  console.log('\nNext: node scripts/test-get-feed.js');
}

main()
  .catch((err) => {
    console.error('Seeding failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
