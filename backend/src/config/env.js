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
  appName: process.env.APP_NAME || 'One Feed', // shown to users on the Pixelfed login page
  // Bluesky needs NO keys: anyone can use its API. These are the public services used to find an account.
  bluesky: {
    appViewUrl: process.env.BLUESKY_APPVIEW_URL || 'https://public.api.bsky.app', // turns a handle into a DID
    plcDirectoryUrl: process.env.BLUESKY_PLC_URL || 'https://plc.directory', // turns a DID into its server (PDS)
  },
  // Pixelfed needs NO keys either: our app registers itself on each Pixelfed server automatically.
  pixelfed: {
    callbackUrl: process.env.PIXELFED_CALLBACK_URL || 'http://localhost:3000/auth/pixelfed/callback',
    defaultInstance: process.env.PIXELFED_DEFAULT_INSTANCE || 'pixelfed.social',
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

}