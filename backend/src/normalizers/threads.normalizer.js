// OWNER: Rawan (Threads integration), written with Fares
// Turns the raw JSON from the Threads API into our shared Post shape (see models/Post.js and docs/API_CONTRACT.md).
// A normalizer is a PURE function: no API calls, no database. That makes it easy to test with saved JSON.
//
// media_type handling:
//   TEXT_POST       -> text only, media: []
//   IMAGE           -> one image
//   VIDEO           -> one video (with its thumbnail as previewUrl)
//   CAROUSEL_ALBUM  -> one entry per child image/video
//   AUDIO           -> kept as a text-only post (skipped when it has no text)
//   REPOST_FACADE   -> SKIPPED: it is only a pointer to someone else's post and has no content of its own

/**
 * @param {object} apiResponse  the full JSON body of GET /v1.0/me/threads (with `data` and `paging`)
 * @param {object} account      the LinkedAccount document ({ _id, platformUserId, username, displayName, avatarUrl })
 * @returns {Array<object>}     posts in the shared shape:
 *   { platform: 'threads', platformPostId, accountId, author: { id, username, name, avatarUrl },
 *     text, media: [{ type, url, previewUrl }], permalink, createdAt: Date,
 *     likeCount: number|null, commentCount: number|null }
 */
export function normalizeThreadsPosts(apiResponse, account) {
  const items = Array.isArray(apiResponse?.data) ? apiResponse.data : [];

  const posts = [];
  for (const item of items) {
    if (item?.media_type === 'REPOST_FACADE') continue;

    const createdAt = parseTimestamp(item?.timestamp);
    // Without an id or a date we cannot store the post (both are required and form the unique key): skip it.
    if (!item?.id || !createdAt) continue;

    const text = item.text || '';
    const media = extractMedia(item);
    if (!text && media.length === 0) continue; // nothing to show (e.g. an audio-only post)

    posts.push({
      platform: 'threads',
      platformPostId: String(item.id),
      accountId: account._id,
      // The API only returns the logged-in user's own posts, so the author is the linked account.
      author: {
        id: account.platformUserId,
        username: item.username || account.username,
        name: account.displayName || account.username,
        avatarUrl: account.avatarUrl,
      },
      text,
      media,
      permalink: item.permalink,
      createdAt,
      // Threads has no like/reply fields on the post itself: threads.service.js fetches each post's
      // insights and attaches the raw answer as item.insights. Missing (no permission / failed) -> null.
      likeCount: insightValue(item.insights, 'likes'),
      commentCount: insightValue(item.insights, 'replies'),
    });
  }
  return posts;
}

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
  if (!m?.media_url) return null;
  if (m.media_type === 'VIDEO') {
    const video = { type: 'video', url: m.media_url };
    if (m.thumbnail_url) video.previewUrl = m.thumbnail_url;
    return video;
  }
  if (m.media_type === 'IMAGE') return { type: 'image', url: m.media_url };
  return null;
}

/**
 * Read one metric from the raw insights JSON:
 *   { data: [ { name: 'likes', values: [ { value: 12 } ] }, { name: 'replies', values: [ { value: 3 } ] } ] }
 * Returns a whole number >= 0, or null when the metric is not there.
 */
function insightValue(insights, metric) {
  const entry = Array.isArray(insights?.data) ? insights.data.find((d) => d?.name === metric) : undefined;
  const value = entry?.values?.[0]?.value ?? entry?.total_value?.value;
  return Number.isInteger(value) && value >= 0 ? value : null;
}

/** Threads sends "2026-12-05T14:30:00+0000" (offset without a colon): add it so every engine parses it. */
function parseTimestamp(value) {
  if (!value) return null;
  const fixed = String(value).replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
  const date = new Date(fixed);
  return Number.isNaN(date.getTime()) ? null : date;
}
