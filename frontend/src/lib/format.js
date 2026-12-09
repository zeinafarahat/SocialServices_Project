// Small formatting helpers used by the components.

export const PLATFORMS = {
  bluesky: {
    name: 'Bluesky',
    tagline: 'Short posts and conversations',
    replies: 'replies',
    reposts: 'reposts',
  },
  pixelfed: {
    name: 'Pixelfed',
    tagline: 'Photos and albums',
    replies: 'comments',
    reposts: 'shares',
  },
};

export const platformName = (platform) => PLATFORMS[platform]?.name ?? platform;

/** "now", "5m", "3h", "2d", then "Dec 4" (and the year when it is not this year). */
export function timeAgo(value, now = Date.now()) {
  const date = new Date(value);
  const seconds = Math.round((now - date.getTime()) / 1000);
  if (seconds < 45) return 'now';
  if (seconds < 3600) return `${Math.round(seconds / 60)}m`;
  if (seconds < 86_400) return `${Math.round(seconds / 3600)}h`;
  if (seconds < 7 * 86_400) return `${Math.round(seconds / 86_400)}d`;
  const sameYear = date.getFullYear() === new Date(now).getFullYear();
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) }).format(date);
}

export const fullDate = (value) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));

export const compact = (value) => new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(value);

export function domainOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** "since 5 min" style text for the "Updated ..." line. */
export function updatedText(date, now) {
  if (!date) return '';
  const seconds = Math.round((now - date.getTime()) / 1000);
  if (seconds < 45) return 'Updated just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `Updated ${minutes} min ago`;
  return `Updated at ${new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(date)}`;
}

/** "https://www.example.com/some/long/path?x=1" -> "example.com/some/long/pa…" (for links inside post text). */
export function shortUrl(url, max = 32) {
  try {
    const { hostname, pathname } = new URL(url);
    const text = hostname.replace(/^www\./, '') + (pathname === '/' ? '' : pathname);
    return text.length > max ? `${text.slice(0, max - 1)}…` : text;
  } catch {
    return url;
  }
}

/** "Synced just now" / "Synced 5m ago" / "Synced Dec 4". */
export function syncedText(value, now) {
  const t = timeAgo(value, now);
  if (t === 'now') return 'Synced just now';
  return /^\d/.test(t) && !/\s/.test(t) ? `Synced ${t} ago` : `Synced ${t}`;
}

const URL_PATTERN = /(https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]])/g;

/** Split post text into plain parts and links, so links can be clickable without ever using innerHTML. */
export function linkify(text) {
  return String(text ?? '')
    .split(URL_PATTERN)
    .filter((part) => part !== '')
    .map((part) => (/^https?:\/\//.test(part) ? { url: part } : part));
}

/** True when the browser can play an HLS (.m3u8) stream itself (Safari can, Chrome/Firefox cannot). */
export function canPlayHls() {
  if (typeof document === 'undefined') return false;
  return document.createElement('video').canPlayType('application/vnd.apple.mpegurl') !== '';
}
