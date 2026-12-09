// Small building blocks used everywhere: icons, platform badges, avatars, the refresh button,
// the error banner and the crash screen.
import { Component, useEffect, useState } from 'react';
import { PLATFORMS, platformName, updatedText } from '../lib/format.js';

// ---------- Icons (simple line icons drawn with SVG paths) ----------
const ICONS = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-8 9a8 8 0 0 1 16 0',
  refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
  heart: 'M12 20s-7.5-4.6-9.5-9.3C1.2 7.4 3.4 4 6.8 4c2 0 3.6 1.1 4.2 2.6h2C13.6 5.1 15.2 4 17.2 4c3.4 0 5.6 3.4 4.3 6.7C19.5 15.4 12 20 12 20z',
  reply: 'M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z',
  repost: 'M7 7h11l-3-3m3 3-3 3M17 17H6l3 3m-3-3 3-3',
  external: 'M14 4h6v6m0-6L11 13M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
  plus: 'M12 5v14M5 12h14',
  logout: 'M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 17l5-5-5-5M15 12H3',
  close: 'M6 6l12 12M18 6 6 18',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zm9 2-4.3-4.3',
  play: 'M8 5v14l11-7z',
  eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  chevronLeft: 'M15 18l-6-6 6-6',
  chevronRight: 'M9 6l6 6-6 6',
  key: 'M15 7a4 4 0 1 1-3.9 4.9L3 20v-3h3v-3h3l1.1-1.1A4 4 0 0 1 15 7z',
  server: 'M4 5h16v6H4zM4 13h16v6H4zM8 8h.01M8 16h.01',
  unlink: 'M9 15l-2 2a3 3 0 0 1-4-4l3-3a3 3 0 0 1 4 0M15 9l2-2a3 3 0 0 1 4 4l-3 3a3 3 0 0 1-4 0M3 3l18 18',
  filter: 'M3 5h18M7 12h10M10 19h4',
};

export function Icon({ name, size = 18, filled = false, className = '' }) {
  return (
    <svg className={`icon ${className}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"
      fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={ICONS[name]} />
    </svg>
  );
}

// ---------- Platform marks (our own simple shapes, not the companies' logos) ----------
export function PlatformGlyph({ platform, size = 16 }) {
  if (platform === 'bluesky') {
    // a little sky: a cloud
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
        <path d="M7 18h10.5a4.5 4.5 0 0 0 .6-9 6 6 0 0 0-11.4 1.6A3.8 3.8 0 0 0 7 18z" fill="currentColor" />
      </svg>
    );
  }
  // a camera aperture for the photo app
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 3.5 15 12M20.5 12 12 15M12 20.5 9 12M3.5 12 12 9" strokeLinecap="round" />
    </svg>
  );
}

export function PlatformBadge({ platform, label = true }) {
  return (
    <span className={`platform-badge ${platform}`} title={platformName(platform)}>
      <PlatformGlyph platform={platform} size={13} />
      {label && <span>{platformName(platform)}</span>}
    </span>
  );
}

export function Avatar({ src, name, size = 42, href, platform }) {
  const [broken, setBroken] = useState(false);
  const initial = (name || '?').trim()[0]?.toUpperCase() ?? '?';
  const image = !src || broken
    ? <span className="avatar-fallback" style={{ width: size, height: size }}>{initial}</span>
    : <img className="avatar" src={src} alt="" width={size} height={size} loading="lazy" onError={() => setBroken(true)} />;
  const inner = (
    <span className="avatar-wrap" style={{ width: size, height: size }}>
      {image}
      {platform && <span className={`avatar-platform ${platform}`}><PlatformGlyph platform={platform} size={9} /></span>}
    </span>
  );
  return href ? <a href={href} target="_blank" rel="noreferrer" tabIndex={-1}>{inner}</a> : inner;
}

// ---------- Refresh button ----------
const TICK_MS = 30_000;

function newPostsText(count) {
  if (!count) return 'No new posts';
  return `${count} new ${count === 1 ? 'post' : 'posts'}`;
}

export function RefreshButton({ refreshing, disabled = false, lastUpdated, newCount, onRefresh }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="refresh-control">
      {lastUpdated && !refreshing && (
        <span className="refresh-status" role="status">{newPostsText(newCount)} · {updatedText(lastUpdated, now)}</span>
      )}
      <button className="button primary" title="Fetch the latest posts from every connected account" onClick={onRefresh} disabled={refreshing || disabled} aria-busy={refreshing}>
        <Icon name="refresh" size={16} className={refreshing ? 'spinning' : ''} />
        {refreshing ? 'Refreshing…' : 'Refresh'}
      </button>
    </div>
  );
}

// ---------- Error banner ----------
function platformMessage(error) {
  const name = PLATFORMS[error.platform]?.name ?? 'A platform';
  if (error.code === 'TOKEN_EXPIRED') return `Your ${name} login has expired.`;
  return error.message || `Couldn't refresh ${name}.`;
}

export function ErrorBanner({ offline, serverDown, errors = [], onRetry, onDismiss, onReconnect }) {
  if (offline) {
    return <div className="banner warning" role="alert"><span>You're offline. Showing the posts you already have.</span></div>;
  }
  if (serverDown) {
    return (
      <div className="banner danger" role="alert">
        <span>Can't reach the server. Please try again in a moment.</span>
        <button className="link-button" onClick={onRetry}>Try again</button>
      </div>
    );
  }
  if (errors.length === 0) return null;
  return (
    <div className="banner danger" role="alert">
      <ul>
        {errors.map((error, index) => (
          <li key={`${error.platform}-${error.code}-${index}`}>
            <PlatformBadge platform={error.platform} label={false} /> {platformMessage(error)}
            {error.code === 'TOKEN_EXPIRED' && <button className="link-button" onClick={() => onReconnect(error.platform)}>Reconnect</button>}
          </li>
        ))}
      </ul>
      <button className="icon-button" aria-label="Dismiss" onClick={onDismiss}><Icon name="close" size={16} /></button>
    </div>
  );
}

// ---------- Crash screen ----------
export class ErrorBoundary extends Component {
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
      <main className="center-screen">
        <section className="glass-card crash-card" role="alert">
          <h1>Something went wrong</h1>
          <p className="muted">This page hit an unexpected error. Your posts are safe.</p>
          <button className="button primary" onClick={() => window.location.reload()}>Reload the page</button>
        </section>
      </main>
    );
  }
}
