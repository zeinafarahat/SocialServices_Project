import { Component, useEffect, useMemo, useState } from 'react';
import mockFeed from '../../docs/mock-posts.json';

// ---------- Refresh, errors and offline handling ----------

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

function RefreshButton({ refreshing, disabled = false, lastUpdated, newCount, onRefresh }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="refresh-control">
      <button className="refresh-button" onClick={onRefresh} disabled={refreshing || disabled} aria-busy={refreshing}>
        <span className={refreshing ? 'refresh-icon spinning' : 'refresh-icon'} aria-hidden="true">↻</span>
        {refreshing ? 'Refreshing…' : 'Refresh feed'}
      </button>
      {lastUpdated && !refreshing && (
        <p className="refresh-status" role="status">
          {newPostsText(newCount)} · Updated {timeAgo(lastUpdated, now)}
        </p>
      )}
    </div>
  );
}

const PLATFORM_NAMES = { threads: 'Threads', instagram: 'Instagram' };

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
      <main className="auth-shell">
        <section className="auth-card crash-card" role="alert">
          <h1>Something went wrong</h1>
          <p className="lede">This page hit an unexpected error. Your posts are safe.</p>
          <button className="refresh-button" onClick={() => window.location.reload()}>Reload the page</button>
        </section>
      </main>
    );
  }
}

// ---------- App ----------

const readJson = (response) => response.json().catch(() => null);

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
  const name = platform === 'instagram' ? 'Instagram' : 'Threads';
  return { inserted: 0, updated: 0, errors: [{ platform, code, message: (DEMO_ERRORS[code] ?? DEMO_ERRORS.PLATFORM_UNREACHABLE)(name) }] };
}

const formatDate = (value) => new Intl.DateTimeFormat(undefined, {
  month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
}).format(new Date(value));

function PlatformMark({ platform }) {
  return <span className={`platform ${platform}`}>{platform === 'instagram' ? 'Instagram' : 'Threads'}</span>;
}

function Login({ demo = false }) {
  const params = new URLSearchParams(window.location.search);
  const denied = params.get('error');
  const destination = (platform) => demo ? '/?demo=1' : `/auth/${platform}/login`;
  return (
    <main className="auth-shell">
      <section className="auth-card">
        <div className="brand-mark">S</div>
        <p className="eyebrow">ONE CALM PLACE FOR YOUR CONTENT</p>
        <h1>Social Integrator</h1>
        <p className="lede">Connect your accounts and see your latest Instagram and Threads posts in one focused feed.</p>
        {denied && <p className="notice error">That connection was cancelled. You can try again whenever you are ready.</p>}
        <div className="login-actions">
          <a className="connect-button threads" href={destination('threads')}><span>◎</span> Continue with Threads</a>
          <a className="connect-button instagram" href={destination('instagram')}><span>◉</span> Continue with Instagram</a>
        </div>
        <p className="fine-print">You can start with either platform, then connect the other from your feed.</p>
      </section>
    </main>
  );
}

function PostCard({ post }) {
  const [mediaIndex, setMediaIndex] = useState(0);
  const item = post.media?.[mediaIndex];
  return <article className="post-card">
    <header className="post-header">
      <img className="avatar" src={post.author.avatarUrl || 'https://placehold.co/80'} alt="" onError={(event) => { event.currentTarget.style.visibility = 'hidden'; }} />
      <div><strong>{post.author.name || post.author.username}</strong><span className="handle">@{post.author.username}</span></div>
      <div className="post-meta"><PlatformMark platform={post.platform} /><time dateTime={post.createdAt}>{formatDate(post.createdAt)}</time></div>
    </header>
    {post.text && <p className="post-text">{post.text}</p>}
    {item && <div className="media-wrap">
      {item.type === 'video'
        ? <video controls poster={item.previewUrl}><source src={item.url} /></video>
        : <img src={item.url} alt={`Media from @${post.author.username}`} onError={(event) => { event.currentTarget.closest('.media-wrap').classList.add('media-error'); }} />}
      {post.media.length > 1 && <div className="carousel-controls">
        <button aria-label="Previous image" onClick={() => setMediaIndex((mediaIndex - 1 + post.media.length) % post.media.length)}>←</button>
        <span>{mediaIndex + 1} / {post.media.length}</span>
        <button aria-label="Next image" onClick={() => setMediaIndex((mediaIndex + 1) % post.media.length)}>→</button>
      </div>}
    </div>}
    <a className="original-link" href={post.permalink} target="_blank" rel="noreferrer">View original <span>↗</span></a>
  </article>;
}

function Feed({ identity, onLogout, demo = false }) {
  const [posts, setPosts] = useState([]);
  const [accounts, setAccounts] = useState(identity.accounts);
  const [filters, setFilters] = useState({ platform: '', accountId: '', author: '', from: '', to: '' });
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

  const query = useMemo(() => new URLSearchParams(Object.entries({ ...filters, page, limit: 12 }).filter(([, value]) => value)).toString(), [filters, page]);
  useEffect(() => {
    if (demo) {
      const filtered = mockFeed.posts.filter((post) => {
        const created = post.createdAt.slice(0, 10);
        return (!filters.platform || post.platform === filters.platform)
          && (!filters.accountId || post.accountId === filters.accountId)
          && (!filters.author || post.author.username.toLowerCase().includes(filters.author.toLowerCase()))
          && (!filters.from || created >= filters.from)
          && (!filters.to || created <= filters.to);
      });
      setTotal(filtered.length);
      setPosts(filtered.slice((page - 1) * 12, page * 12));
      setLoading(false);
      return undefined;
    }
    let active = true;
    setLoading(true);
    fetch(`/api/posts?${query}`).then(async (response) => {
      const data = await readJson(response);
      if (!data) throw new TypeError('Server unreachable');
      if (!response.ok) throw new Error(data.error?.message || 'Could not load the feed.');
      return data;
    }).then((data) => { if (active) { setPosts(data.posts); setTotal(data.total); setServerDown(false); } })
      .catch((error) => {
        if (!active) return;
        if (error instanceof TypeError) setServerDown(true); else setMessage(error.message);
      }).finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [demo, filters, page, query, reloadKey]);

  function showRefreshResult(result) {
    const errors = result.errors ?? [];
    setNewCount(result.inserted ?? 0);
    setLastUpdated(new Date());
    setRefreshErrors(errors);
    setAccounts((current) => current.map((account) => ({ ...account, needsReconnect: errors.some((error) => error.platform === account.platform && error.code === 'TOKEN_EXPIRED') || account.needsReconnect })));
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
      setReloadKey((key) => key + 1);
    } catch (error) {
      if (error instanceof TypeError) setServerDown(true); else setMessage(error.message);
    } finally { setRefreshing(false); }
  }
  async function logout() {
    if (!demo) await fetch('/auth/logout', { method: 'POST' });
    onLogout();
  }
  const pages = Math.max(1, Math.ceil(total / 12));
  const change = (key, value) => { setFilters((current) => ({ ...current, [key]: value })); setPage(1); };

  return <main className="app-shell">
    <header className="topbar"><a className="logo" href="/">Social <em>Integrator</em></a><div className="topbar-actions"><span className="user-name">{identity.user.displayName}</span><button className="text-button" onClick={logout}>Log out</button></div></header>
    <section className="hero"><div><p className="eyebrow">UNIFIED SOCIAL FEED</p><h1>Everything you need,<br /><em>in one place.</em></h1></div><RefreshButton refreshing={refreshing} disabled={!online} lastUpdated={lastUpdated} newCount={newCount} onRefresh={refresh} /></section>
    <section className="accounts" aria-label="Connected accounts">{accounts.map((account) => <div className="account-chip" key={account._id}><PlatformMark platform={account.platform} /><span>@{account.username}</span>{account.needsReconnect && <a href={`/auth/${account.platform}/login`}>Reconnect</a>}</div>)}<a className="add-account" href="/auth/instagram/login">+ Connect account</a></section>
    <section className="filter-bar" aria-label="Feed filters"><select value={filters.platform} onChange={(event) => change('platform', event.target.value)}><option value="">All platforms</option><option value="threads">Threads</option><option value="instagram">Instagram</option></select><select value={filters.accountId} onChange={(event) => change('accountId', event.target.value)}><option value="">All accounts</option>{accounts.map((account) => <option value={account._id} key={account._id}>@{account.username}</option>)}</select><input aria-label="Search authors" placeholder="Search authors" value={filters.author} onChange={(event) => change('author', event.target.value)} /><input aria-label="From date" type="date" value={filters.from} onChange={(event) => change('from', event.target.value)} /><input aria-label="To date" type="date" value={filters.to} onChange={(event) => change('to', event.target.value)} /><button className="text-button" onClick={() => { setFilters({ platform: '', accountId: '', author: '', from: '', to: '' }); setPage(1); }}>Clear</button></section>
    <ErrorBanner offline={!online} serverDown={serverDown} errors={refreshErrors} onRetry={retry} onDismiss={() => setRefreshErrors([])} />
    {message && <p className="notice" role="status">{message}</p>}
    <section className="feed" aria-live="polite">{loading ? <div className="empty-state">Loading your feed…</div> : posts.length ? posts.map((post) => <PostCard key={post._id} post={post} />) : <div className="empty-state"><h2>No posts yet</h2><p>Try refreshing your feed or adjusting the filters.</p></div>}</section>
    {total > 12 && <nav className="pagination" aria-label="Feed pages"><button disabled={page === 1} onClick={() => setPage(page - 1)}>← Previous</button><span>Page {page} of {pages}</span><button disabled={page === pages} onClick={() => setPage(page + 1)}>Next →</button></nav>}
  </main>;
}

function AppContent() {
  const [identity, setIdentity] = useState(undefined);
  const demo = import.meta.env.DEV && new URLSearchParams(window.location.search).get('demo') === '1';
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
    fetch('/api/me').then(async (response) => response.ok ? response.json() : null).then(setIdentity).catch(() => setIdentity(null));
  }, [demo]);
  if (identity === undefined) return <main className="auth-shell"><p>Loading…</p></main>;
  return identity ? <Feed identity={identity} demo={demo} onLogout={() => setIdentity(null)} /> : <Login demo={demo} />;
}

export default function App() {
  return <ErrorBoundary><AppContent /></ErrorBoundary>;
}
import { useEffect, useMemo, useState } from 'react';
import mockFeed from '../../docs/mock-posts.json';

const formatDate = (value) => new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(value));
function PlatformMark({ platform }) { return <span className={`platform ${platform}`}>{platform === 'instagram' ? 'Instagram' : 'Threads'}</span>; }

function Login({ demo }) {
  const destination = (platform) => demo ? '/?demo=1' : `/auth/${platform}/login`;
  return <main className="auth-shell"><section className="auth-copy"><a className="onefeed-logo" href="/"><span className="logo-orbs" />One Feed</a><h1>All your posts.<br />One feed.</h1><p className="lede">Connect Instagram and Threads to see everything you post in one timeline, newest first, with photos and videos.</p><div className="login-actions"><a className="connect-button instagram" href={destination('instagram')}>◎ &nbsp; Continue with Instagram</a><a className="connect-button threads" href={destination('threads')}>@ &nbsp; Continue with Threads</a></div><p className="fine-print">You log in on Instagram or Threads itself, so One Feed never sees your password. Connect one account now and add the other later.</p></section><section className="auth-art" aria-hidden="true"><div className="art-post sunset"><i /><b /><b /><b /></div><div className="art-comment"><i /><b /><b /><b /></div><div className="art-post teal"><i /><b /><b /></div></section></main>;
}

function PostCard({ post }) {
  const [mediaIndex, setMediaIndex] = useState(0); const item = post.media?.[mediaIndex];
  return <article className="post-card"><header className="post-header"><img className="avatar" src={post.author.avatarUrl || 'https://placehold.co/80'} alt="" /><div><strong>{post.author.name || post.author.username}</strong><span className="handle">@{post.author.username}</span></div><div className="post-meta"><PlatformMark platform={post.platform} /><time>{formatDate(post.createdAt)}</time></div></header>{post.text && <p className="post-text">{post.text}</p>}{item && <div className="media-wrap">{item.type === 'video' ? <video controls poster={item.previewUrl}><source src={item.url} /></video> : <img src={item.url} alt={`Media from @${post.author.username}`} />}{post.media.length > 1 && <div className="carousel-controls"><button aria-label="Previous image" onClick={() => setMediaIndex((mediaIndex - 1 + post.media.length) % post.media.length)}>&lt;</button><span>{mediaIndex + 1} / {post.media.length}</span><button aria-label="Next image" onClick={() => setMediaIndex((mediaIndex + 1) % post.media.length)}>&gt;</button></div>}</div>}<a className="original-link" href={post.permalink} target="_blank" rel="noreferrer">View on {post.platform === 'instagram' ? 'Instagram' : 'Threads'} ↗</a></article>;
}

function Feed({ identity, onLogout, demo }) {
  const [posts, setPosts] = useState([]); const [filters, setFilters] = useState({ platform: '', accountId: '', author: '', from: '', to: '' }); const [total, setTotal] = useState(0); const [loading, setLoading] = useState(true); const [refreshing, setRefreshing] = useState(false); const [message, setMessage] = useState(''); const accounts = identity.accounts;
  const query = useMemo(() => new URLSearchParams(Object.entries({ ...filters, page: 1, limit: 12 }).filter(([, value]) => value)).toString(), [filters]);
  useEffect(() => { if (demo) { const filtered = mockFeed.posts.filter((post) => { const day = post.createdAt.slice(0, 10); return (!filters.platform || post.platform === filters.platform) && (!filters.accountId || post.accountId === filters.accountId) && (!filters.author || post.author.username.toLowerCase().includes(filters.author.toLowerCase())) && (!filters.from || day >= filters.from) && (!filters.to || day <= filters.to); }); setPosts(filtered); setTotal(filtered.length); setLoading(false); return; } let alive = true; setLoading(true); fetch(`/api/posts?${query}`).then(async (res) => { if (!res.ok) throw new Error((await res.json()).error?.message); return res.json(); }).then((data) => alive && (setPosts(data.posts), setTotal(data.total))).catch((error) => alive && setMessage(error.message || 'Could not load the feed.')).finally(() => alive && setLoading(false)); return () => { alive = false; }; }, [demo, filters, query]);
  const change = (key, value) => setFilters((current) => ({ ...current, [key]: value }));
  async function refresh() { if (demo) { setMessage('Demo mode: showing the supplied mock posts.'); return; } setRefreshing(true); try { const result = await (await fetch('/api/feed/refresh', { method: 'POST' })).json(); setMessage(`${result.inserted} new posts added.`); } catch { setMessage('Refresh failed.'); } finally { setRefreshing(false); } }
  return <main className="app-shell"><header className="topbar"><a className="onefeed-logo" href="/"><span className="logo-orbs" />One Feed</a><div className="topbar-actions"><small>Updated just now</small><button className="refresh-button" onClick={refresh} disabled={refreshing}>{refreshing ? 'Refreshing...' : 'Refresh'}</button><button className="user-badge" onClick={onLogout} title="Log out">{identity.user.displayName?.[0] || 'O'}</button></div></header><section className="filter-bar"><div className="filter-field"><label>Platform</label><select value={filters.platform} onChange={(e) => change('platform', e.target.value)}><option value="">All</option><option value="instagram">Instagram</option><option value="threads">Threads</option></select></div><div className="filter-field"><label>Account</label><select value={filters.accountId} onChange={(e) => change('accountId', e.target.value)}><option value="">All accounts</option>{accounts.map((a) => <option key={a._id} value={a._id}>@{a.username}</option>)}</select></div><div className="filter-field grow"><label>Author</label><input placeholder="Search by username" value={filters.author} onChange={(e) => change('author', e.target.value)} /></div><div className="filter-field"><label>From</label><input type="date" value={filters.from} onChange={(e) => change('from', e.target.value)} /></div><div className="filter-field"><label>To</label><input type="date" value={filters.to} onChange={(e) => change('to', e.target.value)} /></div><button className="text-button clear" onClick={() => setFilters({ platform: '', accountId: '', author: '', from: '', to: '' })}>Clear filters</button></section>{message && <p className="notice">{message}</p>}<div className="feed-layout"><section className="main-feed"><p className="feed-summary"><strong>{total} posts</strong> · newest first</p>{loading ? <div className="empty-state">Loading your feed...</div> : posts.length ? posts.map((post) => <PostCard key={post._id} post={post} />) : <div className="empty-state"><h2>No posts match these filters</h2><p>Try a wider date range, another account, or clear the author search.</p></div>}</section><aside className="side-panel"><section><h2>Connected accounts</h2>{accounts.map((account) => <div className="side-account" key={account._id}><span className={`account-avatar ${account.platform}`}>{account.username?.[0]?.toUpperCase()}</span><div><strong>@{account.username}</strong><small>{account.platform} · synced now</small></div><i /></div>)}<a className="add-account" href="/auth/instagram/login">+ Connect another account</a></section><section><h2>How this feed works</h2><p>Refresh pulls the latest posts from Instagram and Threads, saves them, and only adds what is new. Posts are sorted by when they were published, newest first.</p></section></aside></div></main>;
}

export default function App() { const [identity, setIdentity] = useState(undefined); const params = new URLSearchParams(window.location.search); const demo = import.meta.env.DEV && params.get('demo') === '1'; const previewLogin = demo && params.get('screen') === 'login'; useEffect(() => { if (demo) { setIdentity({ user: { displayName: 'Omar' }, accounts: [{ _id: 'mock-account-threads', platform: 'threads', username: 'zeina_dev' }, { _id: 'mock-account-ig', platform: 'instagram', username: 'zeina.creates' }] }); return; } fetch('/api/me').then((res) => res.ok ? res.json() : null).then(setIdentity).catch(() => setIdentity(null)); }, [demo]); if (previewLogin) return <Login demo />; if (identity === undefined) return <main className="auth-shell">Loading...</main>; return identity ? <Feed identity={identity} demo={demo} onLogout={() => setIdentity(null)} /> : <Login demo={demo} />; }
