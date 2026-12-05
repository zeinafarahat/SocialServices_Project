// OWNER: Member 4 (sessions)
// Protects routes that need a logged-in user. After OAuth login, the auth controller
// sets req.session.userId; this middleware rejects requests without it.
import { AppError } from '../utils/AppError.js';

export function requireAuth(req, _res, next) {
  if (!req.session?.userId) {
    return next(new AppError(401, 'Please log in first.', 'NOT_LOGGED_IN'));
  }
  next();
}
