// OWNER: Member 3 (backend core & database)
// Opens one connection to MongoDB that the whole app reuses (Mongoose keeps a connection pool).
import mongoose from 'mongoose';

export async function connectDB(uri) {
  mongoose.set('strictQuery', true);

  mongoose.connection.on('connected', () => console.log('MongoDB connected'));
  mongoose.connection.on('disconnected', () => console.warn('MongoDB disconnected'));
  mongoose.connection.on('error', (err) => console.error('MongoDB error:', err.message));

  // Builds the indexes declared in the models (including the unique index
  // that prevents duplicate posts) the first time the app connects.
  await mongoose.connect(uri, { autoIndex: true });
}

export function isDbConnected() {
  return mongoose.connection.readyState === 1;
}
