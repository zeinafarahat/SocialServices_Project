// OWNER: Member 3 (backend core & database)
// Opens one connection to MongoDB that the whole app reuses (Mongoose keeps a connection pool).
import mongoose from 'mongoose';
import { User } from '../models/User.js';
import { LinkedAccount } from '../models/LinkedAccount.js';
import { Post } from '../models/Post.js';
import { OAuthApp } from '../models/OAuthApp.js';

export async function connectDB(uri) {
  mongoose.set('strictQuery', true);

  mongoose.connection.on('connected', () => console.log('MongoDB connected'));
  mongoose.connection.on('disconnected', () => console.warn('MongoDB disconnected'));
  mongoose.connection.on('error', (err) => console.error('MongoDB error:', err.message));

  await mongoose.connect(uri, {
    autoIndex: true,
    // Give up after 10 s instead of hanging when Atlas is unreachable
    // (wrong URI, no internet, or this IP not allowed in Atlas → Network Access).
    serverSelectionTimeoutMS: 10_000,
  });

  // Make the indexes in MongoDB match the models BEFORE the server accepts requests.
  // The most important one is the unique { accountId, platform, platformPostId } index on posts:
  // it is the database-level guarantee that a refresh can never store the same post twice for an account.
  // syncIndexes() also DROPS indexes the models no longer declare. That matters here: the old
  // Threads/Instagram unique index { platform, platformPostId } would otherwise stay in the database and
  // refuse the same home-feed post for a second user. If old duplicate data exists, we say so clearly.
  try {
    await Promise.all([User.syncIndexes(), LinkedAccount.syncIndexes(), Post.syncIndexes(), OAuthApp.syncIndexes()]);
  } catch (err) {
    throw new Error(`Could not build the database indexes: ${err.message}`);
  }
}

export function isDbConnected() {
  return mongoose.connection.readyState === 1;
}
