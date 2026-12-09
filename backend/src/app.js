// Builds the Express app: middleware, routes, error handling.
// Kept separate from server.js so the app can be started (or tested) without opening a port.
import express from 'express';
import session from 'express-session';
import MongoStore from 'connect-mongo';
import { env } from './config/env.js';
import authRoutes from './routes/auth.routes.js';
import apiRoutes from './routes/api.routes.js';
import { notFound, errorHandler } from './middleware/errorHandler.js';

export function createApp() {
  const app = express();

  app.use(express.json());

  // The browser only gets an httpOnly session ID. OAuth tokens stay on the server.
  // Storing sessions in MongoDB makes OAuth logins survive server restarts.
  app.use(
    session({
      name: 'smi.sid',
      secret: env.sessionSecret || 'dev-only-secret-change-me',
      store: MongoStore.create({
        mongoUrl: env.mongoUri,
        collectionName: 'sessions',
      }),
      resave: false,
      saveUninitialized: false,
      cookie: {
        httpOnly: true, // JavaScript in the page cannot read the cookie
        sameSite: 'lax', // allows the redirect back from the Pixelfed login page
        secure: env.nodeEnv === 'production',
        maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
      },
    })
  );

  app.use('/auth', authRoutes);
  app.use('/api', apiRoutes);

  app.use(notFound);
  app.use(errorHandler); // must be last

  return app;
}
