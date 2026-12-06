// OWNER: Member 3 (backend core & database)
// Opens one connection to MongoDB that the whole app reuses (Mongoose keeps a connection pool).
import mongoose from 'mongoose';
import { User } from '../models/User.js';
import { LinkedAccount } from '../models/LinkedAccount.js';
import { Post } from '../models/Post.js';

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

  // Wait until every index declared in the models exists BEFORE the server accepts requests.
  // The most important one is the unique { platform, platformPostId } index on posts:
  // it is the database-level guarantee that a refresh can never store the same post twice.
  // If old duplicate data already exists, building it fails and we say so clearly.
  try {
    await Promise.all([User.init(), LinkedAccount.init(), Post.init()]);
  } catch (err) {
    throw new Error(`Could not build the database indexes: ${err.message}`);
  }
}

export function isDbConnected() {
  return mongoose.connection.readyState === 1;
}
