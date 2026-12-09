// OWNER: Bluesky integration (replaces the Threads normalizer)
// Turns the raw JSON from the Bluesky API into our shared Post shape (see models/Post.js and docs/API_CONTRACT.md).
// A normalizer is a PURE function: no API calls, no database. That makes it easy to test with saved JSON.
//
// Input: { home: <getTimeline JSON>, own: <getAuthorFeed JSON> }, each { feed: [ { post, reason? } ], cursor }
// Embeds (what is attached to a post) we turn into media:
//   app.bsky.embed.images#view          -> images
//   app.bsky.embed.gallery#view         -> images/videos (the newer carousel, up to 10 items)
//   app.bsky.embed.video#view           -> one video (an HLS .m3u8 playlist + thumbnail)
//   app.bsky.embed.recordWithMedia#view -> the media part (a quote post WITH pictures)
//   app.bsky.embed.external#view        -> a link preview card (`link`), or a GIF when it links to a .gif
//   app.bsky.embed.record#view          -> a quote of another post: not shown (only its own text/media)
import { mergeFeeds, toCount, toDate } from './shared.js';

// Moderation labels that mean "blur this until the viewer clicks".
const SENSITIVE_LABELS = new Set(['porn', 'sexual', 'nudity', 'graphic-media', 'gore']);
const REPOST = 'app.bsky.feed.defs#reasonRepost';

/**
 * @param {{ home?: object, own?: object }} raw   output of bluesky.service.js fetchPosts()
 * @param {object} account  the LinkedAccount ({ _id, platformUserId, username, ... })
 * @returns {Array<object>} posts in the shared shape, each with feeds: ['home'] / ['own'] / ['home', 'own']
 */
export function normalizeBlueskyPosts(raw, account) {
  const items = (feed) => (Array.isArray(raw?.[feed]?.feed) ? raw[feed].feed : []);
  return mergeFeeds([
    { feed: 'home', posts: items('home').map((item) => toPost(item, account)) },
    // On the profile feed a repost is SOMEONE ELSE's post that the user shared: not one of "my posts".
    { feed: 'own', posts: items('own').filter((item) => item?.reason?.$type !== REPOST).map((item) => toPost(item, account)) },
  ]);
}

function toPost(item, account) {
  const post = item?.post;
  if (!post?.uri) return null;

  // createdAt is what the author's app says; indexedAt is when Bluesky saw it (used if createdAt is broken).
  const createdAt = toDate(post.record?.createdAt) ?? toDate(post.indexedAt);
  if (!createdAt) return null;

  const text = typeof post.record?.text === 'string' ? post.record.text : '';
  const { media, link } = extractEmbed(post.embed);
  if (!text && media.length === 0 && !link) return null; // e.g. a bare quote of another post: nothing of its own

  const author = post.author ?? {};
  const result = {
    platform: 'bluesky',
    platformPostId: post.uri, // at://did:plc:.../app.bsky.feed.post/<rkey>: globally unique
    accountId: account._id,
    author: {
      id: author.did,
      username: author.handle,
      name: author.displayName || author.handle,
      avatarUrl: author.avatar,
      profileUrl: author.handle ? `https://bsky.app/profile/${author.handle}` : undefined,
    },
    text,
    media,
    sensitive: (post.labels ?? []).some((label) => SENSITIVE_LABELS.has(label?.val)),
    permalink: permalinkFor(post.uri, author.handle),
    createdAt,
    likeCount: toCount(post.likeCount),
    commentCount: toCount(post.replyCount),
    repostCount: toCount(post.repostCount),
  };
  if (link) result.link = link;
  if (item.reason?.$type === REPOST && item.reason.by) {
    result.repostedBy = { username: item.reason.by.handle, name: item.reason.by.displayName || item.reason.by.handle };
  }
  return result;
}

/** at://did:plc:abc/app.bsky.feed.post/3kxyz -> https://bsky.app/profile/<handle>/post/3kxyz */
function permalinkFor(uri, handle) {
  const rkey = String(uri).split('/').pop();
  const who = handle || String(uri).split('/')[2];
  return `https://bsky.app/profile/${who}/post/${rkey}`;
}

function extractEmbed(embed) {
  const none = { media: [], link: undefined };
  if (!embed?.$type) return none;

  switch (embed.$type) {
    case 'app.bsky.embed.images#view':
      return { media: (embed.images ?? []).map(imageFrom).filter(Boolean), link: undefined };

    case 'app.bsky.embed.gallery#view':
      return { media: (embed.items ?? []).map((item) => (item?.playlist ? videoFrom(item) : imageFrom(item))).filter(Boolean), link: undefined };

    case 'app.bsky.embed.video#view':
      return { media: [videoFrom(embed)].filter(Boolean), link: undefined };

    case 'app.bsky.embed.recordWithMedia#view':
      return extractEmbed(embed.media);

    case 'app.bsky.embed.external#view': {
      const ext = embed.external ?? {};
      if (!ext.uri) return none;
      // Bluesky's GIF picker posts a link to a .gif file: show it as a GIF, not as a link card.
      if (/\.gif(\?|$)/i.test(ext.uri)) return { media: [{ type: 'gif', url: ext.uri, alt: ext.title || ext.description }], link: undefined };
      return { media: [], link: { url: ext.uri, title: ext.title, description: ext.description, imageUrl: ext.thumb } };
    }

    default:
      return none; // quotes (record#view) and anything new we do not know yet
  }
}

function imageFrom(image) {
  const url = image?.fullsize || image?.thumb || image?.thumbnail;
  if (!url) return null;
  return { type: 'image', url, previewUrl: image.thumb || image.thumbnail, alt: image.alt || undefined };
}

function videoFrom(video) {
  if (!video?.playlist) return null;
  return { type: 'video', url: video.playlist, previewUrl: video.thumbnail, alt: video.alt || undefined };
}
