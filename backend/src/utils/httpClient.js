/**
 * Shared HTTP client for the Threads and Instagram APIs.
 *
 * - 10 s timeout on every request.
 * - GET requests that fail temporarily (network error, timeout, 5xx) are retried twice with backoff.
 * - Errors are converted to AppError with one of these codes:
 *     RATE_LIMITED (429), TOKEN_EXPIRED (401), PLATFORM_UNREACHABLE (503), PLATFORM_ERROR (502).
 *   Their messages are safe to show to the user (expose = true).
 *
 * Pass the platform name in the request config so error messages name it:
 *   httpClient.get(url, { params, platform: 'Threads' });
 */
import axios from 'axios';
import { AppError } from './AppError.js';

const RETRY_DELAYS_MS = [500, 1500];
const META_RATE_LIMIT_CODES = new Set([4, 17, 32, 613]);
const META_TOKEN_ERROR_CODE = 190;
const USAGE_WARNING_PERCENT = 80;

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

function warnIfNearLimit(response) {
  const raw = response.headers?.['x-app-usage'];
  if (!raw) return;
  try {
    const usage = JSON.parse(raw);
    const highest = Math.max(...Object.values(usage).map(Number).filter(Number.isFinite));
    if (highest >= USAGE_WARNING_PERCENT) {
      console.warn(`[httpClient] ${platformOf(response.config)} API usage at ${highest}% of the limit`);
    }
  } catch {
    // ignore malformed usage header
  }
}

function minutesToWait(headers) {
  const seconds = Number(headers?.['retry-after']);
  return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds / 60) : 'a few';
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
  const metaError = error.response?.data?.error;

  if (status === 429 || META_RATE_LIMIT_CODES.has(metaError?.code)) {
    const wait = minutesToWait(error.response?.headers);
    throw platformError(429, `Rate limited by ${platform}, try again in ${wait} min`, 'RATE_LIMITED');
  }

  if (status === 401 || metaError?.code === META_TOKEN_ERROR_CODE) {
    throw platformError(401, `Your ${platform} login has expired, please reconnect`, 'TOKEN_EXPIRED');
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

  const detail = metaError?.message ?? `HTTP ${status}`;
  throw platformError(502, `${platform} rejected the request: ${detail}`, 'PLATFORM_ERROR');
}

httpClient.interceptors.response.use(onSuccess, onError);