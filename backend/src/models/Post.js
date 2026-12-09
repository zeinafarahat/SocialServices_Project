// OWNER: Member 3
// THE SHARED CONTRACT: every post, from any platform, is stored in this one shape.
// The normalizers (normalizers/*.js) must output objects that match this schema
// (see docs/API_CONTRACT.md). The frontend only ever sees this shape.
import mongoose from 'mongoose';
import { PLATFORMS } from './LinkedAccount.js';

// Which feed(s) of the linked account a post was seen in:
//   home = the account's HOME timeline (posts from people it follows, and its own)
//   own  = the account's OWN posts (its profile)
// One post can be in both (your own post also shows on your home timeline).
export const FEEDS = ['home', 'own'];

const mediaSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['image', 'video', 'gif'], required: true },
    // image URL, mp4 URL, or (Bluesky video) an HLS playlist ending in .m3u8 (see API_CONTRACT.md)
    url: { type: String, required: true },
    previewUrl: { type: String }, // thumbnail / poster for videos
    alt: { type: String }, // description of the image for screen readers
  },
  { _id: false }
);

const postSchema = new mongoose.Schema({
  platform: { type: String, enum: PLATFORMS, required: true },
  // The post's ID on the platform: a Bluesky at:// URI, or the Pixelfed status ID on that server.
  platformPostId: { type: String, required: true },
  // Which of OUR linked accounts fetched it. Home-feed posts belong to other people, so the same post
  // can be stored once per user who sees it (see the unique index below).
  accountId: { type: mongoose.Schema.Types.ObjectId, ref: 'LinkedAccount', required: true },
  feeds: { type: [{ type: String, enum: FEEDS }], default: [] },

  // The person who WROTE the post (on the home feed this is someone the user follows).
  author: {
    id: { type: String },
    username: { type: String },
    name: { type: String },
    avatarUrl: { type: String },
    profileUrl: { type: String },
  },
  // Set when the post is on the home feed because someone the user follows reposted (Bluesky) / boosted (Pixelfed) it.
  repostedBy: {
    username: { type: String },
    name: { type: String },
  },
  text: { type: String, default: '' }, // always plain text (Pixelfed HTML is converted by its normalizer)
  media: { type: [mediaSchema], default: [] },
  // A link preview card (Bluesky "external" embed): the website the post links to.
  link: {
    url: { type: String },
    title: { type: String },
    description: { type: String },
    imageUrl: { type: String },
  },
  sensitive: { type: Boolean, default: false }, // marked sensitive/NSFW: the frontend blurs the media until clicked
  permalink: { type: String }, // link to the original post

  // When the post was published ON THE PLATFORM. The feed is sorted by this.
  // (We do not use Mongoose's automatic timestamps on this model, so the name is free.)
  createdAt: { type: Date, required: true },

  // ENGAGEMENT at the last refresh. null = the platform did not tell us: the frontend shows nothing, never a fake 0.
  // These change over time, so every refresh overwrites them (feed.service.js upsertPosts).
  likeCount: { type: Number, min: 0, default: null }, // Bluesky likes / Pixelfed likes ("favourites")
  commentCount: { type: Number, min: 0, default: null }, // replies
  repostCount: { type: Number, min: 0, default: null }, // Bluesky reposts / Pixelfed shares ("reblogs")
  statsUpdatedAt: { type: Date }, // when the counts were last read from the platform

  firstSeenAt: { type: Date, default: Date.now }, // when our app first stored it
  lastFetchedAt: { type: Date, default: Date.now }, // when a refresh last saw it
});

// NO DUPLICATES: one linked account can hold a given post only ONCE.
// accountId is part of the key because home-feed posts are shared: if two of our users follow the same
// person, each of them needs their own copy (with their own `feeds`). The refresh upserts on this triple.
postSchema.index({ accountId: 1, platform: 1, platformPostId: 1 }, { unique: true });

// THE feed index (GET /api/posts): every feed query filters on accountId and sorts by { createdAt: -1, _id: -1 }.
// Because the index ends in the same order as the sort, MongoDB reads posts already in order and stops after one page.
postSchema.index({ accountId: 1, createdAt: -1, _id: -1 });
// Same, for the Home / My posts tabs (?feed=home or ?feed=mine).
postSchema.index({ accountId: 1, feeds: 1, createdAt: -1, _id: -1 });
postSchema.index({ 'author.username': 1 });

export const Post = mongoose.model('Post', postSchema);
