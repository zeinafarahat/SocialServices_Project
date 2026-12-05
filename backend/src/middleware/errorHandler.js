// OWNER: Member 5 (basic version provided in the skeleton; Member 5 extends it)
// Every error in the app ends up here, so the server never crashes on a bad request
// and the frontend always gets the same JSON shape: { error: { message, code } }.
//
// Express 5 forwards errors thrown in async route handlers here automatically,
// so controllers can simply `throw` or `await` without try/catch.
import { AppError } from '../utils/AppError.js';

export function notFound(req, _res, next) {
  next(new AppError(404, `Route not found: ${req.method} ${req.originalUrl}`, 'NOT_FOUND'));
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  const status = err.statusCode || 500;

  if (err.code === 'NOT_IMPLEMENTED') {
    console.warn(`[${req.method} ${req.originalUrl}] ${err.message}`);
  } else if (status >= 500) {
    console.error(`[${req.method} ${req.originalUrl}]`, err);
  }

  res.status(status).json({
    error: {
      message: err.expose ? err.message : 'Something went wrong on the server.',
      code: err.code || 'INTERNAL_ERROR',
    },
  });
}
