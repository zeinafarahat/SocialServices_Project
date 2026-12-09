// One post in the feed: author, text (with clickable links), photos/videos, link preview, counts.
import { useState } from 'react';
import { PLATFORMS, canPlayHls, compact, domainOf, fullDate, linkify, platformName, shortUrl, timeAgo } from '../lib/format.js';
import { Avatar, Icon, PlatformBadge } from './ui.jsx';

export function PostCard({ post, now }) {
  const author = post.author ?? {};
  return (
    <article className={`post-card ${post.platform}`}>
      {post.repostedBy?.username && (
        <p className="repost-line"><Icon name="repost" size={14} /> {post.platform === 'pixelfed' ? 'Shared' : 'Reposted'} by {post.repostedBy.name || post.repostedBy.username}</p>
      )}
      <header className="post-header">
        <Avatar src={author.avatarUrl} name={author.name || author.username} href={author.profileUrl} />
        <div className="post-author">
          <a className="author-name" href={author.profileUrl} target="_blank" rel="noreferrer">{author.name || author.username}</a>
          <span className="handle">@{author.username}</span>
        </div>
        <div className="post-meta">
          <PlatformBadge platform={post.platform} />
          <time dateTime={post.createdAt} title={fullDate(post.createdAt)}>{timeAgo(post.createdAt, now)}</time>
        </div>
      </header>

      {post.text && <PostText text={post.text} />}
      {post.media?.length > 0 && <Media post={post} />}
      {post.link?.url && <LinkCard link={post.link} />}

      <footer className="post-footer">
        <Stats post={post} />
        <a className="open-link" href={post.permalink} target="_blank" rel="noreferrer">
          Open on {platformName(post.platform)} <Icon name="external" size={14} />
        </a>
      </footer>
    </article>
  );
}

function PostText({ text }) {
  return (
    <p className="post-text">
      {linkify(text).map((part, i) => (typeof part === 'string'
        ? part
        : <a key={i} href={part.url} target="_blank" rel="noreferrer">{shortUrl(part.url)}</a>))}
    </p>
  );
}

/** Likes, replies, reposts. A count that is null (the platform did not say) is simply not shown. */
function Stats({ post }) {
  const words = PLATFORMS[post.platform] ?? PLATFORMS.bluesky;
  const items = [
    { key: 'likes', icon: 'heart', value: post.likeCount, label: post.likeCount === 1 ? 'like' : 'likes' },
    { key: 'replies', icon: 'reply', value: post.commentCount, label: words.replies },
    { key: 'reposts', icon: 'repost', value: post.repostCount, label: words.reposts },
  ].filter((item) => Number.isInteger(item.value));
  if (items.length === 0) return <span />;
  return (
    <div className="post-stats">
      {items.map((item) => (
        <span key={item.key} className={`stat ${item.key}`} title={`${item.value} ${item.label}`}>
          <Icon name={item.icon} size={16} /> {compact(item.value)}<span className="sr-only"> {item.label}</span>
        </span>
      ))}
    </div>
  );
}

/** Photos/videos with a carousel for albums, and a blur cover for sensitive posts. */
function Media({ post }) {
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(!post.sensitive);
  const items = post.media;
  const item = items[Math.min(index, items.length - 1)];
  const go = (step) => setIndex((index + step + items.length) % items.length);

  return (
    <div className={`media ${revealed ? '' : 'blurred'}`}>
      <MediaItem item={item} post={post} />
      {!revealed && (
        <button className="sensitive-cover" onClick={() => setRevealed(true)}>
          <Icon name="eye" size={22} />
          <strong>Sensitive content</strong>
          <span>The author marked this as sensitive. Click to show.</span>
        </button>
      )}
      {items.length > 1 && revealed && (
        <>
          <button className="carousel-arrow left" aria-label="Previous photo" onClick={() => go(-1)}><Icon name="chevronLeft" /></button>
          <button className="carousel-arrow right" aria-label="Next photo" onClick={() => go(1)}><Icon name="chevronRight" /></button>
          <div className="carousel-dots" aria-label={`Photo ${index + 1} of ${items.length}`}>
            {items.map((_, i) => <button key={i} className={i === index ? 'active' : ''} aria-label={`Show photo ${i + 1}`} onClick={() => setIndex(i)} />)}
          </div>
          <span className="carousel-count">{index + 1}/{items.length}</span>
        </>
      )}
    </div>
  );
}

function MediaItem({ item, post }) {
  const [failed, setFailed] = useState(false);
  if (failed && !(item.type === 'video' && item.previewUrl)) return <div className="media-missing">Media unavailable</div>;

  if (item.type === 'video') {
    // Bluesky videos are HLS streams (.m3u8). Browsers that cannot play them (or a video that fails to load)
    // get the thumbnail with a play button that opens the post on the platform.
    if (failed || (item.url.endsWith('.m3u8') && !canPlayHls())) {
      return (
        <a className="video-poster" href={post.permalink} target="_blank" rel="noreferrer">
          {item.previewUrl && <img src={item.previewUrl} alt={item.alt || 'Video'} loading="lazy" />}
          <span className="play-badge"><Icon name="play" size={26} filled /></span>
          <span className="video-hint">Watch on {platformName(post.platform)}</span>
        </a>
      );
    }
    return <video controls playsInline preload="metadata" poster={item.previewUrl} src={item.url} onError={() => setFailed(true)} />;
  }
  if (item.type === 'gif' && !/\.gif(\?|$)/i.test(item.url)) {
    // A "GIF" from Pixelfed is a short silent mp4: loop it like a GIF.
    return <video autoPlay loop muted playsInline src={item.url} poster={item.previewUrl} aria-label={item.alt || 'Animated image'} onError={() => setFailed(true)} />;
  }
  return <img src={item.url} alt={item.alt || `Photo from @${post.author?.username}`} loading="lazy" onError={() => setFailed(true)} />;
}

function LinkCard({ link }) {
  return (
    <a className="link-card" href={link.url} target="_blank" rel="noreferrer">
      {link.imageUrl && <img src={link.imageUrl} alt="" loading="lazy" />}
      <div>
        <small>{domainOf(link.url)}</small>
        {link.title && <strong>{link.title}</strong>}
        {link.description && <p>{link.description}</p>}
      </div>
    </a>
  );
}

/** Grey placeholder cards shown while the feed loads. */
export function PostSkeleton() {
  return (
    <div className="post-card skeleton" aria-hidden="true">
      <div className="post-header"><span className="sk-circle" /><span className="sk-line w40" /></div>
      <span className="sk-line w90" /><span className="sk-line w70" />
      <span className="sk-block" />
    </div>
  );
}
