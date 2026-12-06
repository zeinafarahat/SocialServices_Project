// An error that carries an HTTP status code. Throw it anywhere; errorHandler.js turns it into JSON.
//   throw new AppError(404, 'Post not found');
//   throw new AppError(502, 'Threads API is unavailable', 'PLATFORM_UNAVAILABLE');
export class AppError extends Error {
  constructor(statusCode, message, code) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.expose = statusCode < 500; // client errors are safe to show; server errors get a generic message
  }
}

// Placeholder used by the stubs until each member implements their part.
export function notImplemented(what, owner) {
  const err = new AppError(501, `Not implemented yet: ${what} (${owner})`, 'NOT_IMPLEMENTED');
  err.expose = true; // show who owns it, so teammates know whom to ask
  return err;
}
