// OWNER: Member 1 (X integration)
// Turns the raw JSON from the X API into our shared Post shape (see models/Post.js and docs/API_CONTRACT.md).
// A normalizer is a PURE function: no API calls, no database. That makes it easy to test with saved JSON.

/**
 * @param {object} apiResponse  the full JSON body of GET /2/users/{id}/tweets (with `data` and `includes`)
 * @param {string} accountId    the LinkedAccount _id these posts belong to
 * @returns {Array<object>}     posts in the shared shape:
 *   { platform: 'x', platformPostId, accountId, author: { id, username, name, avatarUrl },
 *     text, media: [{ type, url, previewUrl }], permalink, createdAt: Date }
 */
export function normalizeXPosts(apiResponse, accountId) {
  // TODO (Member 1, Sun 6 Dec):
  // - tweets are in apiResponse.data (may be missing when there are no new posts: return [])
  // - media objects are in apiResponse.includes.media; match them via tweet.attachments.media_keys
  // - photo -> { type: 'image', url }
  // - video / animated_gif -> pick the highest-bitrate mp4 in `variants`, previewUrl = preview_image_url
  // - author comes from apiResponse.includes.users (match tweet.author_id)
  // - permalink: https://x.com/<username>/status/<tweet.id>
  // - createdAt: new Date(tweet.created_at)
  return [];
}
