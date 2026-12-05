// Entry point: check settings, connect to MongoDB, start listening.
import { env, validateEnv } from './config/env.js';
import { connectDB } from './config/db.js';
import { createApp } from './app.js';

async function start() {
  validateEnv();

  try {
    await connectDB(env.mongoUri);
  } catch (err) {
    console.error('Could not connect to MongoDB:', err.message);
    console.error('Check MONGODB_URI in backend/.env and that your IP is allowed in Atlas (Network Access).');
    process.exit(1);
  }

  const app = createApp();
  app.listen(env.port, () => {
    console.log(`Backend running on http://localhost:${env.port}`);
    console.log(`Health check:     http://localhost:${env.port}/api/health`);
  });
}

// Last line of defence: log unexpected errors instead of dying silently.
process.on('unhandledRejection', (reason) => console.error('Unhandled promise rejection:', reason));

start();
