// Small helpers shared by the normalizers. Pure functions: no API calls, no database.

/** A whole number >= 0, or null when the platform did not send one. */
export function toCount(value) {
  return Number.isInteger(value) && value >= 0 ? value : null;
}

/** A Date from an ISO string, or null when it is missing or invalid. */
export function toDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Collect posts from the home feed and the own-posts feed into ONE list.
 * A post found in both feeds (your own post also shows on your home timeline) becomes one entry with
 * feeds: ['home', 'own'] instead of two entries.
 * @param {Array<{ feed: 'home'|'own', posts: Array<object|null> }>} groups
 */
export function mergeFeeds(groups) {
  const byId = new Map();
  for (const { feed, posts } of groups) {
    for (const post of posts) {
      if (!post) continue;
      const existing = byId.get(post.platformPostId);
      if (!existing) {
        byId.set(post.platformPostId, { ...post, feeds: [feed] });
        continue;
      }
      if (!existing.feeds.includes(feed)) existing.feeds.push(feed);
      if (!existing.repostedBy && post.repostedBy) existing.repostedBy = post.repostedBy;
    }
  }
  return [...byId.values()];
}

const NAMED_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/**
 * Pixelfed sends post text as HTML ("<p>Hello<br>world &amp; you</p>"). We store PLAIN TEXT only:
 * line breaks are kept, every tag is removed, and entities like &amp; are decoded.
 * (React shows it as text, so nothing from the post can ever run as code in our page.)
 */
export function htmlToText(html) {
  if (!html) return '';
  return String(html)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>\s*<p[^>]*>/gi, '\n\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity) => {
      if (entity[0] === '#') {
        const code = entity[1].toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
        return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
      }
      return NAMED_ENTITIES[entity.toLowerCase()] ?? match;
    })
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
