import { Component, useEffect, useMemo, useState } from 'react';
import mockFeed from '../../docs/mock-posts.json';

// One Feed: Omar's dark-mode layout + Assem's refresh button, error banner, crash screen and offline handling.
// Demo mode (dev only): http://localhost:5173/?demo=1 uses docs/mock-posts.json instead of the backend.
//   ?demo=1&screen=login              -> the login page
//   ?demo=1&fail=threads&code=TOKEN_EXPIRED -> a refresh that fails for one platform

const PAGE_SIZE = 12;
const PLATFORMS = ['instagram', 'threads'];
const PLATFORM_NAMES = { threads: 'Threads', instagram: 'Instagram' };
const EMPTY_FILTERS = { platform: '', accountId: '', author: '', from: '', to: '' };

// ---------- Small helpers ----------

const readJson = (response) => response.json().catch(() => null);

const formatDate = (value) => new Intl.DateTimeFormat(undefined, {
  month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
}).format(new Date(value));

const formatCount = (value) => new Intl.NumberFormat(undefined, { notation: 'compact' }).format(value);

const TICK_MS = 30_000;

function timeAgo(date, now) {
  const seconds = Math.round((now - date.getTime()) / 1000);
  if (seconds < 45) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(date);
}

function newPostsText(count) {
  if (!count) return 'No new posts';
  return `${count} new ${count === 1 ? 'post' : 'posts'}`;
}

function useOnlineStatus() {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return online;
}

// ---------- Refresh, errors and crash screen ----------

function RefreshButton({ refreshing, disabled = false, lastUpdated, newCount, onRefresh }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="refresh-control">
      {lastUpdated && !refreshing && (
        <small className="refresh-status" role="status">
          {newPostsText(newCount)} · Updated {timeAgo(lastUpdated, now)}
        </small>
      )}
      <button className="refresh-button" onClick={onRefresh} disabled={refreshing || disabled} aria-busy={refreshing}>
        <span className={refreshing ? 'refresh-icon spinning' : 'refresh-icon'} aria-hidden="true">↻</span>
        {refreshing ? 'Refreshing…' : 'Refresh'}
      </button>
    </div>
  );
}

function platformMessage(error) {
  const name = PLATFORM_NAMES[error.platform] ?? 'A platform';
  if (error.code === 'TOKEN_EXPIRED') return `Your ${name} login has expired.`;
  return error.message || `Couldn't refresh ${name}.`;
}

function ErrorBanner({ offline, serverDown, errors = [], onRetry, onDismiss }) {
  if (offline) {
    return (
      <div className="error-banner offline" role="alert">
        <span>You're offline. Showing the posts you already have.</span>
      </div>
    );
  }
  if (serverDown) {
    return (
      <div className="error-banner" role="alert">
        <span>Can't reach the server. Please try again in a moment.</span>
        <button className="text-button" onClick={onRetry}>Try again</button>
      </div>
    );
  }
  if (errors.length === 0) return null;
  return (
    <div className="error-banner" role="alert">
      <ul>
        {errors.map((error, index) => (
          <li key={`${error.platform}-${error.code}-${index}`}>
            {platformMessage(error)}
            {error.code === 'TOKEN_EXPIRED' && <a href={`/auth/${error.platform}/login`}>Reconnect</a>}
          </li>
        ))}
      </ul>
      <button className="text-button" aria-label="Dismiss" onClick={onDismiss}>×</button>
    </div>
  );
}

class ErrorBoundary extends Component {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error('UI crashed:', error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <main className="crash-shell">
        <section className="crash-card" role="alert">
          <h1>Something went wrong</h1>
          <p className="lede">This page hit an unexpected error. Your posts are safe.</p>
          <button className="refresh-button" onClick={() => window.location.reload()}>Reload the page</button>
        </section>
      </main>
    );
  }
}

// ---------- Demo mode ----------

const DEMO_ERRORS = {
  TOKEN_EXPIRED: (name) => `${name} session expired, please reconnect.`,
  RATE_LIMITED: (name) => `Rate limited by ${name}, try again in a few min`,
  PLATFORM_UNREACHABLE: (name) => `Can't reach ${name} right now`,
};

function demoRefreshResult() {
  const params = new URLSearchParams(window.location.search);
  const platform = params.get('fail');
  if (!platform) return { inserted: 0, updated: mockFeed.posts.length, errors: [] };
  const code = params.get('code') || 'PLATFORM_UNREACHABLE';
  const name = PLATFORM_NAMES[platform] ?? 'Threads';
  return { inserted: 0, updated: 0, errors: [{ platform, code, message: (DEMO_ERRORS[code] ?? DEMO_ERRORS.PLATFORM_UNREACHABLE)(name) }] };
}

function demoFilter(posts, filters) {
  return posts.filter((post) => {
    const day = post.createdAt.slice(0, 10);
    return (!filters.platform || post.platform === filters.platform)
      && (!filters.accountId || post.accountId === filters.accountId)
      && (!filters.author || post.author.username.toLowerCase().includes(filters.author.toLowerCase()))
      && (!filters.from || day >= filters.from)
      && (!filters.to || day <= filters.to);
  });
}

// ---------- Pieces of the page ----------

function Logo() {
  return <a className="onefeed-logo" href="/"><span className="logo-orbs" />One Feed</a>;
}

function PlatformMark({ platform }) {
  return <span className={`platform ${platform}`}>{PLATFORM_NAMES[platform] ?? platform}</span>;
}

function Login({ demo = false }) {
  const denied = new URLSearchParams(window.location.search).get('error');
  const destination = (platform) => (demo ? '/?demo=1' : `/auth/${platform}/login`);
  return (
    <main className="auth-shell">
      <section className="auth-copy">
        <Logo />
        <h1>All your posts.<br />One feed.</h1>
        <p className="lede">Connect Instagram and Threads to see everything you post in one timeline, newest first, with photos and videos.</p>
        {denied && <p className="notice error">That connection was cancelled. You can try again whenever you are ready.</p>}
        <div className="login-actions">
          <a className="connect-button instagram" href={destination('instagram')}>◎ &nbsp; Continue with Instagram</a>
          <a className="connect-button threads" href={destination('threads')}>@ &nbsp; Continue with Threads</a>
        </div>
        <p className="fine-print">You log in on Instagram or Threads itself, so One Feed never sees your password. Connect one account now and add the other later.</p>
      </section>
      <section className="auth-art" aria-hidden="true">
        <div className="art-post sunset"><i /><b /><b /><b /></div>
        <div className="art-comment"><i /><b /><b /><b /></div>
        <div className="art-post teal"><i /><b /><b /></div>
      </section>
    </main>
  );
}

/** Likes and comments as stored at the last refresh. null/missing = the platform did not tell us: show nothing. */
function PostStats({ post }) {
  const hasLikes = Number.isInteger(post.likeCount);
  const hasComments = Number.isInteger(post.commentCount);
  if (!hasLikes && !hasComments) return <span />;
  const likeWord = post.likeCount === 1 ? 'like' : 'likes';
  const commentWord = post.platform === 'threads'
    ? (post.commentCount === 1 ? 'reply' : 'replies')
    : (post.commentCount === 1 ? 'comment' : 'comments');
  return (
    <div className="post-stats">
      {hasLikes && <span title={`${post.likeCount} ${likeWord}`}><span aria-hidden="true">♥</span> {formatCount(post.likeCount)}<span className="sr-only"> {likeWord}</span></span>}
      {hasComments && <span title={`${post.commentCount} ${commentWord}`}><span aria-hidden="true">💬</span> {formatCount(post.commentCount)}<span className="sr-only"> {commentWord}</span></span>}
    </div>
  );
}

function PostCard({ post }) {
  const [mediaIndex, setMediaIndex] = useState(0);
  const item = post.media?.[mediaIndex];
  const count = post.media?.length ?? 0;
  return (
    <article className="post-card">
      <header className="post-header">
        <img className="avatar" src={post.author.avatarUrl || 'https://placehold.co/80'} alt="" onError={(event) => { event.currentTarget.style.visibility = 'hidden'; }} />
        <div><strong>{post.author.name || post.author.username}</strong><span className="handle">@{post.author.username}</span></div>
        <div className="post-meta"><PlatformMark platform={post.platform} /><time dateTime={post.createdAt}>{formatDate(post.createdAt)}</time></div>
      </header>
      {post.text && <p className="post-text">{post.text}</p>}
      {item && (
        <div className="media-wrap">
          {item.type === 'video'
            ? <video controls poster={item.previewUrl}><source src={item.url} /></video>
            : <img src={item.url} alt={`Media from @${post.author.username}`} onError={(event) => { event.currentTarget.closest('.media-wrap').classList.add('media-error'); }} />}
          {count > 1 && (
            <div className="carousel-controls">
              <button aria-label="Previous image" onClick={() => setMediaIndex((mediaIndex - 1 + count) % count)}>&lt;</button>
              <span>{mediaIndex + 1} / {count}</span>
              <button aria-label="Next image" onClick={() => setMediaIndex((mediaIndex + 1) % count)}>&gt;</button>
            </div>
          )}
        </div>
      )}
      <footer className="post-footer">
        <PostStats post={post} />
        <a className="original-link" href={post.permalink} target="_blank" rel="noreferrer">View on {PLATFORM_NAMES[post.platform]} ↗</a>
      </footer>
    </article>
  );
}

function FilterBar({ filters, accounts, onChange, onClear }) {
  return (
    <section className="filter-bar" aria-label="Feed filters">
      <div className="filter-field">
        <label htmlFor="f-platform">Platform</label>
        <select id="f-platform" value={filters.platform} onChange={(e) => onChange('platform', e.target.value)}>
          <option value="">All</option>
          <option value="instagram">Instagram</option>
          <option value="threads">Threads</option>
        </select>
      </div>
      <div className="filter-field">
        <label htmlFor="f-account">Account</label>
        <select id="f-account" value={filters.accountId} onChange={(e) => onChange('accountId', e.target.value)}>
          <option value="">All accounts</option>
          {accounts.map((a) => <option key={a._id} value={a._id}>@{a.username}</option>)}
        </select>
      </div>
      <div className="filter-field grow">
        <label htmlFor="f-author">Author</label>
        <input id="f-author" placeholder="Search by username" value={filters.author} onChange={(e) => onChange('author', e.target.value)} />
      </div>
      <div className="filter-field">
        <label htmlFor="f-from">From</label>
        <input id="f-from" type="date" value={filters.from} onChange={(e) => onChange('from', e.target.value)} />
      </div>
      <div className="filter-field">
        <label htmlFor="f-to">To</label>
        <input id="f-to" type="date" value={filters.to} onChange={(e) => onChange('to', e.target.value)} />
      </div>
      <button className="text-button clear" onClick={onClear}>Clear filters</button>
    </section>
  );
}

function SidePanel({ accounts }) {
  // Offer the platform that is not connected yet (same browser, so it is added to this user).
  const missing = PLATFORMS.filter((p) => !accounts.some((a) => a.platform === p));
  return (
    <aside className="side-panel">
      <section>
        <h2>Connected accounts</h2>
        {accounts.map((account) => (
          <div className="side-account" key={account._id}>
            <span className={`account-avatar ${account.platform}`}>{account.username?.[0]?.toUpperCase()}</span>
            <div>
              <strong>@{account.username}</strong>
              <small>{PLATFORM_NAMES[account.platform]}{account.needsReconnect ? ' · login expired' : ' · connected'}</small>
            </div>
            {account.needsReconnect
              ? <a className="reconnect" href={`/auth/${account.platform}/login`}>Reconnect</a>
              : <i aria-hidden="true" />}
          </div>
        ))}
        {missing.map((platform) => (
          <a key={platform} className="add-account" href={`/auth/${platform}/login`}>+ Connect {PLATFORM_NAMES[platform]}</a>
        ))}
      </section>
      <section>
        <h2>How this feed works</h2>
        <p>Refresh pulls the latest posts from Instagram and Threads, saves them, and only adds what is new. Like and comment counts are updated on every refresh. Posts are sorted by when they were published, newest first.</p>
      </section>
    </aside>
  );
}

// ---------- The feed page ----------

function Feed({ identity, onLogout, demo = false }) {
  const [posts, setPosts] = useState([]);
  const [accounts, setAccounts] = useState(identity.accounts ?? []);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [message, setMessage] = useState('');
  const [lastUpdated, setLastUpdated] = useState(null);
  const [newCount, setNewCount] = useState(0);
  const [refreshErrors, setRefreshErrors] = useState([]);
  const [serverDown, setServerDown] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const online = useOnlineStatus();

  const query = useMemo(
    () => new URLSearchParams(Object.entries({ ...filters, page, limit: PAGE_SIZE }).filter(([, value]) => value)).toString(),
    [filters, page]
  );

  useEffect(() => {
    if (demo) {
      const filtered = demoFilter(mockFeed.posts, filters);
      setTotal(filtered.length);
      setPosts(filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE));
      setLoading(false);
      return undefined;
    }
    let active = true;
    setLoading(true);
    fetch(`/api/posts?${query}`)
      .then(async (response) => {
        const data = await readJson(response);
        if (!data) throw new TypeError('Server unreachable');
        if (!response.ok) throw new Error(data.error?.message || 'Could not load the feed.');
        return data;
      })
      .then((data) => { if (active) { setPosts(data.posts); setTotal(data.total); setServerDown(false); } })
      .catch((error) => {
        if (!active) return;
        if (error instanceof TypeError) setServerDown(true); else setMessage(error.message);
      })
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [demo, filters, page, query, reloadKey]);

  function showRefreshResult(result) {
    const errors = result.errors ?? [];
    setNewCount(result.inserted ?? 0);
    setLastUpdated(new Date());
    setRefreshErrors(errors);
    setAccounts((current) => current.map((account) => ({
      ...account,
      needsReconnect: errors.some((e) => e.platform === account.platform && e.code === 'TOKEN_EXPIRED') || account.needsReconnect,
    })));
  }

  function retry() {
    setServerDown(false);
    setMessage('');
    setReloadKey((key) => key + 1);
  }

  async function refresh() {
    if (!online) return;
    setRefreshing(true); setMessage(''); setServerDown(false);
    if (demo) {
      await new Promise((resolve) => setTimeout(resolve, 800));
      showRefreshResult(demoRefreshResult());
      setRefreshing(false);
      return;
    }
    try {
      const response = await fetch('/api/feed/refresh', { method: 'POST' });
      const result = await readJson(response);
      if (!result) throw new TypeError('Server unreachable');
      if (!response.ok) throw new Error(result.error?.message || 'Refresh failed.');
      showRefreshResult(result);
      setPage(1);
      setReloadKey((key) => key + 1); // reload the list so new posts and new like counts appear
    } catch (error) {
      if (error instanceof TypeError) setServerDown(true); else setMessage(error.message);
    } finally {
      setRefreshing(false);
    }
  }

  async function logout() {
    if (!demo) await fetch('/auth/logout', { method: 'POST' }).catch(() => {});
    onLogout();
  }

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const change = (key, value) => { setFilters((current) => ({ ...current, [key]: value })); setPage(1); };
  const clear = () => { setFilters(EMPTY_FILTERS); setPage(1); };

  return (
    <main className="app-shell">
      <header className="topbar">
        <Logo />
        <div className="topbar-actions">
          <RefreshButton refreshing={refreshing} disabled={!online} lastUpdated={lastUpdated} newCount={newCount} onRefresh={refresh} />
          <button className="user-badge" onClick={logout} title={`Log out ${identity.user?.displayName ?? ''}`.trim()}>
            {identity.user?.displayName?.[0]?.toUpperCase() || '?'}
          </button>
        </div>
      </header>

      <FilterBar filters={filters} accounts={accounts} onChange={change} onClear={clear} />
      <ErrorBanner offline={!online} serverDown={serverDown} errors={refreshErrors} onRetry={retry} onDismiss={() => setRefreshErrors([])} />
      {message && <p className="notice" role="status">{message}</p>}

      <div className="feed-layout">
        <section className="main-feed" aria-live="polite">
          <p className="feed-summary"><strong>{total} {total === 1 ? 'post' : 'posts'}</strong> · newest first</p>
          {loading
            ? <div className="empty-state">Loading your feed…</div>
            : posts.length
              ? posts.map((post) => <PostCard key={post._id} post={post} />)
              : <div className="empty-state"><h2>No posts match</h2><p>Try refreshing, a wider date range, another account, or clear the author search.</p></div>}
          {total > PAGE_SIZE && (
            <nav className="pagination" aria-label="Feed pages">
              <button disabled={page === 1} onClick={() => setPage(page - 1)}>← Previous</button>
              <span>Page {page} of {pages}</span>
              <button disabled={page === pages} onClick={() => setPage(page + 1)}>Next →</button>
            </nav>
          )}
        </section>
        <SidePanel accounts={accounts} />
      </div>
    </main>
  );
}

// ---------- App ----------

function AppContent() {
  const [identity, setIdentity] = useState(undefined);
  const params = new URLSearchParams(window.location.search);
  const demo = import.meta.env.DEV && params.get('demo') === '1';
  const previewLogin = demo && params.get('screen') === 'login';

  useEffect(() => {
    if (demo) {
      setIdentity({
        user: { displayName: 'Omar' },
        accounts: [
          { _id: 'mock-account-threads', platform: 'threads', username: 'zeina_dev', needsReconnect: false },
          { _id: 'mock-account-ig', platform: 'instagram', username: 'zeina.creates', needsReconnect: false },
        ],
      });
      return;
    }
    fetch('/api/me').then((response) => (response.ok ? response.json() : null)).then(setIdentity).catch(() => setIdentity(null));
  }, [demo]);

  if (previewLogin) return <Login demo />;
  if (identity === undefined) return <main className="crash-shell"><p className="lede">Loading…</p></main>;
  return identity ? <Feed identity={identity} demo={demo} onLogout={() => setIdentity(null)} /> : <Login demo={demo} />;
}

export default function App() {
  return <ErrorBoundary><AppContent /></ErrorBoundary>;
}
