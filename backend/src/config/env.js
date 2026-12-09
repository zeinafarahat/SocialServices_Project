// Reads every setting from environment variables (the .env file in development).
// Nothing secret is ever written in the source code: this is the "no hard-coded keys" rule.
import dotenv from 'dotenv';

dotenv.config({ quiet: true });

export const env = {
  port: Number(process.env.PORT) || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  mongoUri: process.env.MONGODB_URI,
  sessionSecret: process.env.SESSION_SECRET,
  tokenEncryptionKey: process.env.TOKEN_ENCRYPTION_KEY,
  threads: {
    appId: process.env.THREADS_APP_ID, // the THREADS app ID, not the Meta/Facebook one
    appSecret: process.env.THREADS_APP_SECRET,
    callbackUrl: process.env.THREADS_CALLBACK_URL,
  },
  instagram: {
    appId: process.env.INSTAGRAM_APP_ID,
    appSecret: process.env.INSTAGRAM_APP_SECRET,
    callbackUrl: process.env.INSTAGRAM_CALLBACK_URL,
    configId: process.env.INSTAGRAM_CONFIG_ID, // Facebook Login for Business configuration (holds the permissions)
  },
};

// Called once when the server starts, so a missing setting fails loudly
// with a clear message instead of crashing later in a confusing way.
export function validateEnv() {
  const required = {
    MONGODB_URI: env.mongoUri,
    SESSION_SECRET: env.sessionSecret,
    TOKEN_ENCRYPTION_KEY: env.tokenEncryptionKey,
  };
  const missing = Object.entries(required)
    .filter(([, value]) => !value)
    .map(([name]) => name);

  if (missing.length > 0) {
    console.error(`Missing required settings in backend/.env: ${missing.join(', ')}`);
    console.error('Copy backend/.env.example to backend/.env and fill them in.');
    process.exit(1);
  }

  // Platform keys are optional at startup so each member can run the server
  // before every platform is set up. Their routes will report what is missing.
  if (!env.threads.appId) console.warn('THREADS_APP_ID not set: Threads login will not work yet.');
  if (!env.instagram.appId) console.warn('INSTAGRAM_APP_ID not set: Instagram login will not work yet.');
}