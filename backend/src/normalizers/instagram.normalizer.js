// OWNER: Member 2 (Instagram integration)
// Turns the raw JSON from the Instagram API into our shared Post shape (see models/Post.js and docs/API_CONTRACT.md).
// A normalizer is a PURE function: no API calls, no database. That makes it easy to test with saved JSON.

/**
 * @param {object} apiResponse  the full JSON body of GET /me/media (with `data` and `paging`)
 * @param {object} account      the LinkedAccount document ({ _id, platformUserId, username, displayName, avatarUrl })
 * @returns {Array<object>}     posts in the shared shape:
 *   { platform: 'instagram', platformPostId, accountId, author: { id, username, name, avatarUrl },
 *     text, media: [{ type, url, previewUrl }], permalink, createdAt: Date }
 */
export function normalizeInstagramPosts(apiResponse, account) {
  // TODO (Member 2, Sun 6 Dec):
  // - posts are in apiResponse.data
  // - IMAGE  -> media: [{ type: 'image', url: item.media_url }]
  // - VIDEO  -> media: [{ type: 'video', url: item.media_url, previewUrl: item.thumbnail_url }]
  // - CAROUSEL_ALBUM -> one media entry per item.children.data[]
  // - text = item.caption || ''
  // - author comes from the account (Instagram only returns your own media)
  // - permalink = item.permalink, createdAt = new Date(item.timestamp)
  return [];
}
