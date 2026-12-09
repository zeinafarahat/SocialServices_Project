/**
 * Shared HTTP client for the Bluesky and Pixelfed APIs.
 *
 * - 10 s timeout on every request.
 * - GET requests that fail temporarily (network error, timeout, 5xx) are retried twice with backoff.
 * - Errors are converted to AppError with one of these codes:
 *     RATE_LIMITED (429), TOKEN_EXPIRED (401), PLATFORM_UNREACHABLE (503), PLATFORM_ERROR (502).
 *   Their messages are safe to show to the user (expose = true).
 *
 * Pass the platform name in the request config so error messages name it:
 *   httpClient.get(url, { params, platform: 'Bluesky' });
 *
 * Each platform reports errors in its own JSON shape; readApiError() understands all of them:
 *   Bluesky (XRPC):     { "error": "ExpiredToken", "message": "Token has expired" }
 *   Pixelfed/Mastodon:  { "error": "invalid_grant", "error_description": "..." }  or  { "error": "Record not found" }
 *   Pixelfed (Laravel): { "message": "Unauthenticated." }
 */
import axios from 'axios';
import { AppError } from './AppError.js';

const RETRY_DELAYS_MS = [500, 1500];
// Bluesky answers an expired/invalid token with HTTP 400 and one of these names (not with 401).
const TOKEN_ERROR_NAMES = new Set(['ExpiredToken', 'InvalidToken', 'AuthenticationRequired']);
const LOW_REMAINING_REQUESTS = 20;

export const httpClient = axios.create({
  timeout: 10_000,
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const platformOf = (config) => config?.platform ?? 'the platform';

function platformError(statusCode, message, code) {
  const error = new AppError(statusCode, message, code);
  error.expose = true;
  return error;
}

/** Both platforms send how many requests are left in this window; warn before we hit the limit. */
function warnIfNearLimit(response) {
  const headers = response.headers ?? {};
  const remaining = Number(headers['ratelimit-remaining'] ?? headers['x-ratelimit-remaining']);
  if (Number.isFinite(remaining) && remaining < LOW_REMAINING_REQUESTS) {
    console.warn(`[httpClient] only ${remaining} ${platformOf(response.config)} API requests left in this window`);
  }
}

/**
 * How long until the limit resets. Headers: Retry-After (seconds), RateLimit-Reset (Bluesky: unix seconds),
 * X-RateLimit-Reset (Pixelfed/Mastodon: a date).
 */
function minutesToWait(headers) {
  const retryAfter = Number(headers?.['retry-after']);
  if (Number.isFinite(retryAfter) && retryAfter > 0) return Math.ceil(retryAfter / 60);

  const reset = headers?.['ratelimit-reset'] ?? headers?.['x-ratelimit-reset'];
  if (reset) {
    const resetMs = /^\d+$/.test(String(reset)) ? Number(reset) * 1000 : Date.parse(reset);
    const minutes = Math.ceil((resetMs - Date.now()) / 60_000);
    if (Number.isFinite(minutes) && minutes > 0) return minutes;
  }
  return 'a few';
}

/** { name, message } from any platform's error body (see the shapes at the top of this file). */
export function readApiError(data) {
  if (!data || typeof data !== 'object') return {};
  const name = typeof data.error === 'string' ? data.error : undefined;
  const message =
    (typeof data.message === 'string' && data.message) ||
    (typeof data.error_description === 'string' && data.error_description) ||
    (typeof data.error?.message === 'string' && data.error.message) ||
    name;
  return { name, message };
}

function isTemporary(error) {
  return !error.response || error.response.status >= 500;
}

function canRetry(config) {
  const isGet = (config.method ?? 'get').toLowerCase() === 'get';
  return isGet && Boolean(config.url) && (config.retryCount ?? 0) < RETRY_DELAYS_MS.length;
}

function onSuccess(response) {
  warnIfNearLimit(response);
  return response;
}

async function onError(error) {
  if (axios.isCancel(error)) throw error;

  const config = error.config ?? {};
  const platform = platformOf(config);
  const status = error.response?.status;
  const apiError = readApiError(error.response?.data);

  if (status === 429 || apiError.name === 'RateLimitExceeded') {
    const wait = minutesToWait(error.response?.headers);
    throw platformError(429, `Rate limited by ${platform}, try again in ${wait} min`, 'RATE_LIMITED');
  }

  if (status === 401 || TOKEN_ERROR_NAMES.has(apiError.name)) {
    const expired = platformError(401, `Your ${platform} login has expired, please reconnect`, 'TOKEN_EXPIRED');
    expired.apiError = apiError; // the login flows use this to tell "wrong password" apart from "expired"
    throw expired;
  }

  if (isTemporary(error)) {
    if (canRetry(config)) {
      const attempt = config.retryCount ?? 0;
      config.retryCount = attempt + 1;
      await sleep(RETRY_DELAYS_MS[attempt]);
      return httpClient(config);
    }
    const reason = error.response
      ? `${platform} is having problems (HTTP ${status})`
      : `Can't reach ${platform} right now`;
    throw platformError(503, reason, 'PLATFORM_UNREACHABLE');
  }

  const detail = apiError.message ?? `HTTP ${status}`;
  const rejected = platformError(502, `${platform} rejected the request: ${detail}`, 'PLATFORM_ERROR');
  rejected.apiError = apiError;
  rejected.httpStatus = status;
  throw rejected;
}

httpClient.interceptors.response.use(onSuccess, onError);
