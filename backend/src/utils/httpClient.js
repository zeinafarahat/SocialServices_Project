// OWNER: Member 5
// The ONE axios instance that Members 1 and 2 use to call the Threads and Instagram APIs.
// Having it in one place means timeouts, retries and rate-limit handling are written once.
import axios from 'axios';

export const httpClient = axios.create({
  timeout: 10_000, // never let a slow platform hang our server for more than 10 s
});

// TODO (Member 5, Sat 5 Dec):
// 1. Retry up to 2 times with backoff (e.g. 500 ms, then 1500 ms) on network errors and 5xx responses.
// 2. On a rate limit, do NOT retry. Threads and Instagram are Meta APIs: they report it as a Graph API
//    error object (error.code 4, 17, 32 or 613) and send usage in the 'X-App-Usage' header.
//    Then throw an AppError(429, 'Rate limited by <platform>, try again in N min', 'RATE_LIMITED').
// 3. On 401, throw an AppError(401, ..., 'TOKEN_EXPIRED') so the service can refresh the token.
// 4. Turn network errors (ENOTFOUND, ECONNRESET, timeout) into AppError(503, ..., 'PLATFORM_UNREACHABLE').
// Tip: use httpClient.interceptors.response.use(onSuccess, onError).
