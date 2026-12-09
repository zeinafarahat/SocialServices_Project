// One Feed: the React app.
//   No session      -> <Login>: connect Bluesky or Pixelfed
//   Logged in       -> <Feed>: Home / My posts from every connected account, newest first
//
// Demo mode (development only) uses docs/mock-posts.json instead of the backend:
//   http://localhost:5173/?demo=1                 the feed
//   http://localhost:5173/?demo=1&screen=login    the login page
//   http://localhost:5173/?demo=1&fail=bluesky    a refresh where Bluesky's login has expired
import { useCallback, useEffect, useState } from 'react';
import { api } from './lib/api.js';
import { Feed } from './components/Feed.jsx';
import { Login } from './components/Login.jsx';
import { ErrorBoundary } from './components/ui.jsx';

const DEMO_IDENTITY = {
  user: { displayName: 'Zeina', avatarUrl: 'https://i.pravatar.cc/100?img=47' },
  accounts: [
    { _id: 'mock-account-bluesky', platform: 'bluesky', username: 'zeina.bsky.social', displayName: 'Zeina', avatarUrl: 'https://i.pravatar.cc/100?img=47', profileUrl: 'https://bsky.app/profile/zeina.bsky.social', lastSyncedAt: new Date(Date.now() - 4 * 60_000).toISOString(), needsReconnect: false },
    { _id: 'mock-account-pixelfed', platform: 'pixelfed', username: 'zeina', displayName: 'Zeina', avatarUrl: 'https://i.pravatar.cc/100?img=47', profileUrl: 'https://pixelfed.social/zeina', lastSyncedAt: new Date(Date.now() - 4 * 60_000).toISOString(), needsReconnect: false },
  ],
};

/** Messages the backend can send back in the URL after a Pixelfed login (?error=...&reason=...). */
function readLoginNotice() {
  const params = new URLSearchParams(window.location.search);
  const error = params.get('error');
  const reason = params.get('reason');
  if (!error) return '';
  // Clean the address bar so the message does not come back on every reload.
  params.delete('error'); params.delete('reason');
  const rest = params.toString();
  window.history.replaceState(null, '', `${window.location.pathname}${rest ? `?${rest}` : ''}`);
  if (error === 'pixelfed_denied') return 'Pixelfed connection was cancelled. You can try again whenever you are ready.';
  return reason || 'Connecting failed. Please try again.';
}

function AppContent() {
  const [identity, setIdentity] = useState(undefined); // undefined = still loading, null = logged out
  const [notice] = useState(readLoginNotice);
  const params = new URLSearchParams(window.location.search);
  const demo = import.meta.env.DEV && params.get('demo') === '1';
  const demoLogin = demo && params.get('screen') === 'login';

  const loadIdentity = useCallback(async () => {
    if (demo) { setIdentity(demoLogin ? null : DEMO_IDENTITY); return; }
    try {
      setIdentity(await api.me());
    } catch {
      setIdentity(null);
    }
  }, [demo, demoLogin]);

  useEffect(() => { loadIdentity(); }, [loadIdentity]);

  async function logout() {
    if (!demo) await api.logout().catch(() => {});
    setIdentity(null);
  }

  if (identity === undefined) {
    return <main className="center-screen"><span className="loader" aria-label="Loading" /></main>;
  }
  if (!identity) {
    return <Login demo={demo} notice={notice} onConnected={() => (demo ? setIdentity(DEMO_IDENTITY) : loadIdentity())} />;
  }
  return <Feed identity={identity} demo={demo} initialNotice={notice} onLogout={logout} onIdentityChange={setIdentity} />;
}

export default function App() {
  return <ErrorBoundary><AppContent /></ErrorBoundary>;
}
