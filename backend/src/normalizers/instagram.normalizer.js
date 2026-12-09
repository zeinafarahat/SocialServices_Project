// OWNER: Member 2 (Instagram integration)
// Turns the raw JSON from the Instagram API into our shared Post shape (see models/Post.js and docs/API_CONTRACT.md).
// A normalizer is a PURE function: no API calls, no database. That makes it easy to test with saved JSON.

/**
 * @param {object} apiResponse  the full JSON body of GET /me/media (with `data` and `paging`)
 * @param {object} account      the LinkedAccount document ({ _id, platformUserId, username, displayName, avatarUrl })
 * @returns {Array<object>}     posts in the shared shape:
 *   { platform: 'instagram', platformPostId, accountId, author: { id, username, name, avatarUrl },
 *     text, media: [{ type, url, previewUrl }], permalink, createdAt: Date,
 *     likeCount: number|null, commentCount: number|null }
 */
export function normalizeInstagramPosts(apiResponse, account) {
  const items = Array.isArray(apiResponse?.data) ? apiResponse.data : [];

  const posts = [];
  for (const item of items) {
    const createdAt = parseTimestamp(item?.timestamp);
    // Without an id or a date we cannot store the post (both are required and form the unique key): skip it.
    if (!item?.id || !createdAt) continue;

    posts.push({
      platform: 'instagram',
      platformPostId: String(item.id),
      accountId: account._id,
      // Instagram only returns the logged-in user's own media, so the author is the linked account.
      author: {
        id: account.platformUserId,
        username: item.username || account.username,
        name: account.displayName || account.username,
        avatarUrl: account.avatarUrl,
      },
      text: item.caption || '',
      media: extractMedia(item),
      permalink: item.permalink,
      createdAt,
      likeCount: toCount(item.like_count), // missing when the owner hid likes -> null
      commentCount: toCount(item.comments_count),
    });
  }
  return posts;
}

/** IMAGE / VIDEO give one media entry, CAROUSEL_ALBUM gives one per child. */
function extractMedia(item) {
  if (item.media_type === 'CAROUSEL_ALBUM') {
    const children = Array.isArray(item.children?.data) ? item.children.data : [];
    return children.map(toMedia).filter(Boolean);
  }
  const single = toMedia(item);
  return single ? [single] : [];
}

/** One IMAGE or VIDEO object -> { type, url, previewUrl? }, or null when it has no usable URL. */
function toMedia(m) {
  if (!m?.media_url) return null; // e.g. media removed for copyright reasons
  if (m.media_type === 'VIDEO') {
    const video = { type: 'video', url: m.media_url };
    if (m.thumbnail_url) video.previewUrl = m.thumbnail_url;
    return video;
  }
  if (m.media_type === 'IMAGE') return { type: 'image', url: m.media_url };
  return null;
}

/** A whole number >= 0, or null when Instagram did not send one. */
function toCount(value) {
  return Number.isInteger(value) && value >= 0 ? value : null;
}

/**
 * Instagram sends "2026-12-05T14:30:00+0000" (offset without a colon). Add the colon so every
 * JavaScript engine parses it, and return null for a missing or invalid date.
 */
function parseTimestamp(value) {
  if (!value) return null;
  const fixed = String(value).replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
  const date = new Date(fixed);
  return Number.isNaN(date.getTime()) ? null : date;
}
