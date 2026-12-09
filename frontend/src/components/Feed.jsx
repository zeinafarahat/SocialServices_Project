// The main page after login: sidebar + Home / My posts feed with filters, refresh, errors and "Load more".
import { useCallback, useEffect, useMemo, useState } from 'react';
import mockFeed from '../../../docs/mock-posts.json';
import { ServerDownError, api } from '../lib/api.js';
import { platformName } from '../lib/format.js';
import { ConnectDialog } from './ConnectDialog.jsx';
import { PostCard, PostSkeleton } from './PostCard.jsx';
import { Sidebar } from './Sidebar.jsx';
import { ErrorBanner, Icon, RefreshButton } from './ui.jsx';

const PAGE_SIZE = 15;
const EMPTY_FILTERS = { author: '', accountId: '', from: '', to: '' };
const TITLES = {
  home: { title: 'Home', subtitle: 'Posts from the people you follow' },
  mine: { title: 'My posts', subtitle: 'Everything you posted' },
};

function useOnlineStatus() {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, []);
  return online;
}

function useNow(intervalMs = 60_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

/** Demo mode: filter the mock posts in the browser exactly like the backend would. */
function demoQuery(params) {
  const filtered = mockFeed.posts.filter((post) => {
    const day = post.createdAt.slice(0, 10);
    const who = `${post.author.username} ${post.author.name}`.toLowerCase();
    return (!params.feed || post.feeds.includes(params.feed === 'mine' ? 'own' : 'home'))
      && (!params.platform || post.platform === params.platform)
      && (!params.accountId || post.accountId === params.accountId)
      && (!params.author || who.includes(params.author.toLowerCase()))
      && (!params.from || day >= params.from)
      && (!params.to || day <= params.to);
  });
  const start = (params.page - 1) * params.limit;
  return { posts: filtered.slice(start, start + params.limit), total: filtered.length, page: params.page, limit: params.limit };
}

export function Feed({ identity, demo = false, onLogout, onIdentityChange, initialNotice }) {
  const accounts = identity.accounts ?? [];
  const [feed, setFeed] = useState('home');
  const [platform, setPlatform] = useState('');
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  const [posts, setPosts] = useState([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [newCount, setNewCount] = useState(0);
  const [refreshErrors, setRefreshErrors] = useState([]);
  const [serverDown, setServerDown] = useState(false);
  const [notice, setNotice] = useState(initialNotice ?? '');
  const [dialog, setDialog] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const online = useOnlineStatus();
  const now = useNow();

  const query = useMemo(() => {
    const params = { feed, platform, ...filters, limit: PAGE_SIZE };
    return Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v !== undefined));
  }, [feed, platform, filters]);

  const load = useCallback(async (pageToLoad) => {
    const params = { ...query, page: pageToLoad };
    if (demo) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      return demoQuery({ ...params, limit: PAGE_SIZE });
    }
    return api.posts(params);
  }, [demo, query]);

  // First page: whenever the tab, platform or filters change (or after a refresh).
  useEffect(() => {
    let active = true;
    setLoading(true);
    load(1)
      .then((data) => { if (active) { setPosts(data.posts); setTotal(data.total); setPage(1); setServerDown(false); } })
      .catch((error) => { if (!active) return; if (error instanceof ServerDownError) setServerDown(true); else setNotice(error.message); })
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [load, reloadKey]);

  async function loadMore() {
    setLoadingMore(true);
    try {
      const data = await load(page + 1);
      setPosts((current) => [...current, ...data.posts]);
      setTotal(data.total);
      setPage(page + 1);
    } catch (error) {
      if (error instanceof ServerDownError) setServerDown(true); else setNotice(error.message);
    } finally {
      setLoadingMore(false);
    }
  }

  const refresh = useCallback(async () => {
    if (!navigator.onLine) return;
    setRefreshing(true); setNotice(''); setServerDown(false);
    try {
      let result;
      if (demo) {
        await new Promise((resolve) => setTimeout(resolve, 900));
        const fail = new URLSearchParams(window.location.search).get('fail');
        result = fail
          ? { inserted: 0, updated: 0, errors: [{ platform: fail, code: 'TOKEN_EXPIRED', message: '' }] }
          : { inserted: 0, updated: mockFeed.posts.length, errors: [] };
      } else {
        result = await api.refresh();
      }
      setNewCount(result.inserted ?? 0);
      setLastUpdated(new Date());
      setRefreshErrors(result.errors ?? []);
      if (!demo) onIdentityChange(await api.me()); // updated "synced" times and "login expired" flags
      setReloadKey((key) => key + 1);
    } catch (error) {
      if (error instanceof ServerDownError) setServerDown(true); else setNotice(error.message);
    } finally {
      setRefreshing(false);
    }
  }, [demo, onIdentityChange]);

  // A freshly connected account has never been synced: fetch its posts right away.
  const needsFirstSync = accounts.some((a) => !a.lastSyncedAt && !a.needsReconnect);
  useEffect(() => {
    if (needsFirstSync && !demo) refresh();
  }, [needsFirstSync, demo, refresh]);

  async function disconnect(account) {
    const ok = window.confirm(`Disconnect @${account.username} (${platformName(account.platform)})?\n\nIts saved posts are removed from One Feed. Nothing is deleted on ${platformName(account.platform)}.`);
    if (!ok) return;
    try {
      if (!demo) await api.disconnect(account._id);
      onIdentityChange({ ...identity, accounts: accounts.filter((a) => a._id !== account._id) });
      if (filters.accountId === account._id) setFilters((f) => ({ ...f, accountId: '' }));
      setReloadKey((key) => key + 1);
    } catch (error) {
      setNotice(error.message);
    }
  }

  async function connected(platformJustConnected) {
    setDialog(null);
    if (demo) { setNotice(`Demo mode: ${platformName(platformJustConnected)} would be connected now.`); return; }
    onIdentityChange(await api.me()); // new account appears; its first sync starts automatically
  }

  const setFilter = (key, value) => setFilters((current) => ({ ...current, [key]: value }));
  const activeFilterCount = Object.values(filters).filter(Boolean).length;
  const { title, subtitle } = TITLES[feed];
  const visibleAccounts = accounts.filter((a) => !platform || a.platform === platform);

  return (
    <div className="app-shell">
      <div className="aurora subtle" aria-hidden="true"><i /><i /><i /></div>
      <Sidebar
        user={identity.user} accounts={accounts} feed={feed} platform={platform} now={now}
        onFeed={setFeed} onPlatform={(p) => { setPlatform(p); setFilter('accountId', ''); }}
        onConnect={setDialog} onDisconnect={disconnect} onLogout={onLogout}
      />

      <main className="feed-column">
        <header className="feed-header">
          <div>
            <h1>{title}</h1>
            <p className="muted">{subtitle}{platform ? ` on ${platformName(platform)}` : ' on Bluesky and Pixelfed'}</p>
          </div>
          <RefreshButton refreshing={refreshing} disabled={!online || accounts.length === 0} lastUpdated={lastUpdated} newCount={newCount} onRefresh={refresh} />
        </header>

        {/* Mobile only: the Home / My posts tabs (on desktop they are in the sidebar) */}
        <div className="mobile-tabs" role="tablist">
          {Object.entries(TITLES).map(([id, t]) => (
            <button key={id} role="tab" aria-selected={feed === id} className={feed === id ? 'active' : ''} onClick={() => setFeed(id)}>{t.title}</button>
          ))}
        </div>

        <div className="toolbar">
          <label className="search">
            <Icon name="search" size={17} />
            <input aria-label="Search by author" placeholder="Search by name or handle" value={filters.author} onChange={(e) => setFilter('author', e.target.value)} />
          </label>
          <button className={`button ghost ${showFilters || activeFilterCount > 1 || (activeFilterCount === 1 && !filters.author) ? 'on' : ''}`} onClick={() => setShowFilters(!showFilters)} aria-expanded={showFilters}>
            <Icon name="filter" size={16} /> Filters{activeFilterCount > 0 ? ` · ${activeFilterCount}` : ''}
          </button>
        </div>

        {showFilters && (
          <section className="filter-panel glass-card" aria-label="More filters">
            <label className="field compact">
              <span>Account</span>
              <select value={filters.accountId} onChange={(e) => setFilter('accountId', e.target.value)}>
                <option value="">All accounts</option>
                {visibleAccounts.map((a) => <option key={a._id} value={a._id}>@{a.username} · {platformName(a.platform)}</option>)}
              </select>
            </label>
            <label className="field compact">
              <span>From</span>
              <input type="date" value={filters.from} max={filters.to || undefined} onChange={(e) => setFilter('from', e.target.value)} />
            </label>
            <label className="field compact">
              <span>To</span>
              <input type="date" value={filters.to} min={filters.from || undefined} onChange={(e) => setFilter('to', e.target.value)} />
            </label>
            <button className="link-button" onClick={() => setFilters(EMPTY_FILTERS)} disabled={activeFilterCount === 0}>Clear all</button>
          </section>
        )}

        <ErrorBanner
          offline={!online} serverDown={serverDown} errors={refreshErrors}
          onRetry={() => { setServerDown(false); setReloadKey((k) => k + 1); }}
          onDismiss={() => setRefreshErrors([])} onReconnect={setDialog}
        />
        {notice && <p className="banner info" role="status">{notice}<button className="icon-button" aria-label="Dismiss" onClick={() => setNotice('')}><Icon name="close" size={15} /></button></p>}

        {!loading && <p className="feed-count"><strong>{total}</strong> {total === 1 ? 'post' : 'posts'} · newest first · Refresh fetches the <strong>latest</strong> posts, not the most popular</p>}

        <section className="feed" aria-live="polite" aria-busy={loading}>
          {loading
            ? [0, 1, 2].map((i) => <PostSkeleton key={i} />)
            : posts.length > 0
              ? posts.map((post) => <PostCard key={post._id} post={post} now={now} />)
              : <EmptyState accounts={accounts} feed={feed} filtered={activeFilterCount > 0 || Boolean(platform)} refreshing={refreshing} onConnect={setDialog} onRefresh={refresh} />}
        </section>

        {!loading && posts.length < total && (
          <button className="button ghost load-more" onClick={loadMore} disabled={loadingMore}>
            {loadingMore ? 'Loading…' : `Load more (${total - posts.length} left)`}
          </button>
        )}
      </main>

      {dialog && (
        <ConnectDialog initialPlatform={dialog} demo={demo} connected={accounts.filter((a) => !a.needsReconnect).map((a) => a.platform)}
          onClose={() => setDialog(null)} onConnected={connected} />
      )}
    </div>
  );
}

function EmptyState({ accounts, feed, filtered, refreshing, onConnect, onRefresh }) {
  if (accounts.length === 0) {
    return (
      <div className="empty glass-card">
        <h2>Connect an account to start</h2>
        <p className="muted">Your feed is empty because no account is connected right now.</p>
        <div className="empty-actions">
          <button className="button primary bluesky-fill" onClick={() => onConnect('bluesky')}>Connect Bluesky</button>
          <button className="button primary pixelfed-fill" onClick={() => onConnect('pixelfed')}>Connect Pixelfed</button>
        </div>
      </div>
    );
  }
  if (refreshing) return <div className="empty glass-card"><h2>Fetching your feeds…</h2><p className="muted">This takes a few seconds the first time.</p></div>;
  if (filtered) return <div className="empty glass-card"><h2>No posts match</h2><p className="muted">Try another platform, a wider date range, or clear the search.</p></div>;
  return (
    <div className="empty glass-card">
      <h2>{feed === 'mine' ? 'No posts of yours yet' : 'Nothing here yet'}</h2>
      <p className="muted">{feed === 'mine' ? 'Post something on Bluesky or Pixelfed, then press Refresh.' : 'Press Refresh to pull the latest posts from the people you follow.'}</p>
      <button className="button primary" onClick={onRefresh}><Icon name="refresh" size={16} /> Refresh now</button>
    </div>
  );
}
