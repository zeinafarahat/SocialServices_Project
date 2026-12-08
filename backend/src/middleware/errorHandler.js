/**
 * Central error handling for the Express app.
 *
 * Every error ends up in errorHandler, so the server never crashes on a bad request
 * and the frontend always receives the same shape: { error: { message, code } }.
 *
 * - Known library errors (invalid JSON body, Mongoose validation, bad ids, duplicate keys)
 *   are converted to clear 4xx errors.
 * - Server errors (5xx) are logged in full, but the client only sees a generic message
 *   unless the error was created with expose = true. Stack traces are never sent.
 *
 * Express 5 forwards errors thrown in async route handlers here automatically.
 */
import { AppError } from '../utils/AppError.js';

const GENERIC_MESSAGE = 'Something went wrong on the server.';

export function notFound(req, _res, next) {
  next(new AppError(404, `Route not found: ${req.method} ${req.originalUrl}`, 'NOT_FOUND'));
}

function toAppError(err) {
  if (err instanceof AppError) return err;

  if (err.type === 'entity.parse.failed') {
    return new AppError(400, 'Request body is not valid JSON', 'INVALID_JSON');
  }
  if (err.type === 'entity.too.large') {
    return new AppError(413, 'Request body is too large', 'PAYLOAD_TOO_LARGE');
  }
  if (err.name === 'CastError') {
    return new AppError(400, `Invalid value for "${err.path}"`, 'INVALID_VALUE');
  }
  if (err.name === 'ValidationError') {
    const fields = Object.keys(err.errors ?? {}).join(', ');
    return new AppError(400, fields ? `Invalid data: ${fields}` : 'Invalid data', 'VALIDATION_ERROR');
  }
  if (err.code === 11000) {
    return new AppError(409, 'This record already exists', 'DUPLICATE');
  }

  return new AppError(500, GENERIC_MESSAGE, 'INTERNAL_ERROR');
}

export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  const appError = toAppError(err);
  const { statusCode } = appError;
  const code = appError.code || (statusCode >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR');
  const route = `[${req.method} ${req.originalUrl}]`;

  if (code === 'NOT_IMPLEMENTED') {
    console.warn(route, appError.message);
  } else if (statusCode >= 500) {
    console.error(route, err);
  }

  res.status(statusCode).json({
    error: {
      message: appError.expose ? appError.message : GENERIC_MESSAGE,
      code,
    },
  });
}