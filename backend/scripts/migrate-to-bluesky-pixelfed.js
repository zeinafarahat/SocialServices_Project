// OWNER: Zeina (backend core & database)
// ONE-TIME CLEAN-UP after switching from Threads/Instagram to Bluesky/Pixelfed.
//
// Old documents use platforms the models no longer allow ('threads', 'instagram'). This script removes:
//   - their posts and linked accounts (including their saved tokens)
//   - users left with NO linked account at all (they could only log in through Threads/Instagram)
//   - sessions of those users
// It also makes the indexes match the new models (drops the old { platform, platformPostId } unique index).
//
// It only SHOWS what it would delete unless you add --apply:
//   cd backend && node scripts/migrate-to-bluesky-pixelfed.js           (dry run: counts only)
//   cd backend && node scripts/migrate-to-bluesky-pixelfed.js --apply   (really delete)
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { connectDB } from '../src/config/db.js';
import { User } from '../src/models/User.js';
import { LinkedAccount } from '../src/models/LinkedAccount.js';
import { Post } from '../src/models/Post.js';

const OLD_PLATFORMS = ['threads', 'instagram'];
const apply = process.argv.includes('--apply');

async function main() {
  if (!env.mongoUri) throw new Error('MONGODB_URI is not set (backend/.env).');
  // connectDB also runs syncIndexes(), which already replaces the old indexes with the new ones.
  await connectDB(env.mongoUri);
  console.log(`Database "${mongoose.connection.name}" on ${mongoose.connection.host}${apply ? '' : '  (DRY RUN: nothing is deleted)'}`);

  const oldPosts = await Post.countDocuments({ platform: { $in: OLD_PLATFORMS } });
  const oldAccounts = await LinkedAccount.find({ platform: { $in: OLD_PLATFORMS } }).select('userId').lean();
  const affectedUserIds = [...new Set(oldAccounts.map((a) => String(a.userId)))];
  const stillLinked = await LinkedAccount.distinct('userId', {
    userId: { $in: affectedUserIds },
    platform: { $nin: OLD_PLATFORMS },
  });
  const orphanUserIds = affectedUserIds.filter((id) => !stillLinked.some((kept) => String(kept) === id));

  console.log(`Old posts (Threads/Instagram):     ${oldPosts}`);
  console.log(`Old linked accounts:               ${oldAccounts.length}`);
  console.log(`Users left with no account at all: ${orphanUserIds.length}`);

  if (!apply) {
    console.log('\nRun again with --apply to delete them.');
    return;
  }

  const posts = await Post.deleteMany({ platform: { $in: OLD_PLATFORMS } });
  const accounts = await LinkedAccount.deleteMany({ platform: { $in: OLD_PLATFORMS } });
  const users = await User.deleteMany({ _id: { $in: orphanUserIds } });
  // Sessions are stored by connect-mongo as JSON text; remove the ones that belong to deleted users.
  const sessions = await mongoose.connection.db.collection('sessions').deleteMany({
    $or: orphanUserIds.map((id) => ({ session: { $regex: `"userId":"${id}"` } })).concat([{ _id: null }]),
  });
  console.log(`\nDeleted ${posts.deletedCount} posts, ${accounts.deletedCount} accounts, ${users.deletedCount} users, ${sessions.deletedCount} sessions.`);
}

main()
  .catch((err) => {
    console.error('Migration failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
