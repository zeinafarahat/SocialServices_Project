// Every call from the browser to our backend goes through here.
// Vite forwards /api and /auth to the backend (vite.config.js), and the session cookie is sent automatically.
// The browser never sees a platform token: it only talks to OUR server.

/** Thrown when the backend cannot be reached at all (server stopped, no network). */
export class ServerDownError extends Error {}

async function request(path, options = {}) {
  let response;
  try {
    response = await fetch(path, { credentials: 'same-origin', ...options });
  } catch {
    throw new ServerDownError("Can't reach the server.");
  }
  const data = await response.json().catch(() => null);
  if (!data) throw new ServerDownError("Can't reach the server.");
  if (!response.ok) {
    const error = new Error(data.error?.message || 'Something went wrong.');
    error.status = response.status;
    error.code = data.error?.code;
    throw error;
  }
  return data;
}

const json = (body) => ({ headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

export const api = {
  /** The logged-in user and their accounts, or null when nobody is logged in. */
  async me() {
    try {
      return await request('/api/me');
    } catch (error) {
      if (error.status === 401) return null;
      throw error;
    }
  },
  posts: (params) => request(`/api/posts?${new URLSearchParams(params)}`),
  refresh: () => request('/api/feed/refresh', { method: 'POST' }),
  disconnect: (accountId) => request(`/api/accounts/${encodeURIComponent(accountId)}`, { method: 'DELETE' }),
  blueskyLogin: (identifier, appPassword) => request('/auth/bluesky/login', { method: 'POST', ...json({ identifier, appPassword }) }),
  logout: () => request('/auth/logout', { method: 'POST' }),
};

/** Pixelfed uses a normal OAuth redirect: the whole page goes to the backend, then to the Pixelfed server. */
export const pixelfedLoginUrl = (instance) => `/auth/pixelfed/login?instance=${encodeURIComponent(instance)}`;
