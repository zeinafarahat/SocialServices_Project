// OWNER: Pixelfed integration (replaces the Instagram normalizer)
// Turns the raw JSON from the Pixelfed API into our shared Post shape (see models/Post.js and docs/API_CONTRACT.md).
// A normalizer is a PURE function: no API calls, no database. That makes it easy to test with saved JSON.
//
// Input: { home: [Status], own: [Status] } where Status is the Mastodon-compatible status object:
//   { id, created_at, content (HTML), sensitive, spoiler_text, url, account: {...},
//     media_attachments: [ { type: image|video|gifv|audio|unknown, url, preview_url, description } ],
//     favourites_count, replies_count, reblogs_count, reblog: <Status>|null }
// A "boost" (Pixelfed's repost) is a wrapper status whose `reblog` holds the original post.
import { htmlToText, mergeFeeds, toCount, toDate } from './shared.js';

/**
 * @param {{ home?: Array<object>, own?: Array<object> }} raw   output of pixelfed.service.js fetchPosts()
 * @param {object} account  the LinkedAccount ({ _id, platformUserId, username, ... })
 * @returns {Array<object>} posts in the shared shape, each with feeds: ['home'] / ['own'] / ['home', 'own']
 */
export function normalizePixelfedPosts(raw, account) {
  const items = (feed) => (Array.isArray(raw?.[feed]) ? raw[feed] : []);
  return mergeFeeds([
    { feed: 'home', posts: items('home').map((status) => toPost(status, account)) },
    // A boost on the user's profile is someone else's post: not one of "my posts".
    { feed: 'own', posts: items('own').filter((status) => !status?.reblog).map((status) => toPost(status, account)) },
  ]);
}

function toPost(wrapper, account) {
  if (!wrapper?.id) return null;
  const status = wrapper.reblog ?? wrapper; // for a boost, use the ORIGINAL post
  const createdAt = toDate(status.created_at);
  if (!status.id || !createdAt) return null;

  const media = (status.media_attachments ?? []).map(toMedia).filter(Boolean);
  const body = htmlToText(status.content);
  const warning = (status.spoiler_text ?? '').trim(); // a content warning written by the author
  const text = warning ? `${warning}\n\n${body}`.trim() : body;
  if (!text && media.length === 0) return null;

  const author = status.account ?? {};
  const result = {
    platform: 'pixelfed',
    platformPostId: String(status.id),
    accountId: account._id,
    author: {
      id: author.id != null ? String(author.id) : undefined,
      username: author.acct || author.username, // "zeina" on the same server, "zeina@other.server" elsewhere
      name: author.display_name || author.username,
      avatarUrl: author.avatar,
      profileUrl: author.url,
    },
    text,
    media,
    sensitive: Boolean(status.sensitive || warning),
    permalink: status.url || status.uri,
    createdAt,
    likeCount: toCount(status.favourites_count),
    commentCount: toCount(status.replies_count),
    repostCount: toCount(status.reblogs_count),
  };
  if (wrapper.reblog && wrapper.account) {
    result.repostedBy = { username: wrapper.account.acct || wrapper.account.username, name: wrapper.account.display_name || wrapper.account.username };
  }
  return result;
}

/** image -> image, video -> video, gifv (a silent looping mp4) -> gif. Audio/unknown are skipped. */
function toMedia(m) {
  if (!m?.url) return null;
  const alt = m.description || undefined;
  if (m.type === 'image') return { type: 'image', url: m.url, previewUrl: m.preview_url || undefined, alt };
  if (m.type === 'video') return { type: 'video', url: m.url, previewUrl: m.preview_url || undefined, alt };
  if (m.type === 'gifv') return { type: 'gif', url: m.url, previewUrl: m.preview_url || undefined, alt };
  return null;
}
