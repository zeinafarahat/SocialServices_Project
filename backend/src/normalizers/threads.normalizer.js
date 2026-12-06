// OWNER: Rawan (Threads integration)
// Turns the raw JSON from the Threads API into our shared Post shape (see models/Post.js and docs/API_CONTRACT.md).
// A normalizer is a PURE function: no API calls, no database. That makes it easy to test with saved JSON.

/**
 * @param {object} apiResponse  the full JSON body of GET /v1.0/me/threads (with `data` and `paging`)
 * @param {object} account      the LinkedAccount document ({ _id, platformUserId, username, displayName, avatarUrl })
 * @returns {Array<object>}     posts in the shared shape:
 *   { platform: 'threads', platformPostId, accountId, author: { id, username, name, avatarUrl },
 *     text, media: [{ type, url, previewUrl }], permalink, createdAt: Date }
 */
export function normalizeThreadsPosts(apiResponse, account) {
  // TODO (Rawan, Sun 6 Dec):
  // - posts are in apiResponse.data (may be empty: return [])
  // - TEXT_POST      -> media: []
  // - IMAGE          -> media: [{ type: 'image', url: item.media_url }]
  // - VIDEO          -> media: [{ type: 'video', url: item.media_url, previewUrl: item.thumbnail_url }]
  // - CAROUSEL_ALBUM -> one media entry per item.children.data[]
  // - skip REPOST_FACADE and AUDIO (or keep their text only) and say so in the report
  // - text = item.text || ''
  // - author comes from the account (the API only returns the logged-in user's own posts)
  // - permalink = item.permalink, createdAt = new Date(item.timestamp)
  return [];
}
