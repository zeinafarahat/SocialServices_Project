// OWNER: Member 3
// THE SHARED CONTRACT: every post, from any platform, is stored in this one shape.
// Members 1 and 2's normalizers must output objects that match this schema
// (see docs/API_CONTRACT.md). The frontend only ever sees this shape.
import mongoose from 'mongoose';
import { PLATFORMS } from './LinkedAccount.js';

const mediaSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['image', 'video', 'gif'], required: true },
    url: { type: String, required: true }, // image URL or playable video (mp4) URL
    previewUrl: { type: String }, // thumbnail / poster for videos
  },
  { _id: false }
);

const postSchema = new mongoose.Schema({
  platform: { type: String, enum: PLATFORMS, required: true },
  platformPostId: { type: String, required: true }, // the post's ID on Threads / Instagram
  accountId: { type: mongoose.Schema.Types.ObjectId, ref: 'LinkedAccount', required: true },

  author: {
    id: { type: String },
    username: { type: String },
    name: { type: String },
    avatarUrl: { type: String },
  },
  text: { type: String, default: '' },
  media: { type: [mediaSchema], default: [] },
  permalink: { type: String }, // link to the original post

  // When the post was published ON THE PLATFORM. The feed is sorted by this.
  // (We do not use Mongoose's automatic timestamps on this model, so the name is free.)
  createdAt: { type: Date, required: true },

  // ENGAGEMENT: how many likes and comments the post had at the last refresh.
  // null = the platform did not tell us (e.g. the owner hid the like count, or the Threads insights
  // permission was not granted). The frontend shows nothing in that case, never a fake 0.
  // These change over time, so every refresh overwrites them (feed.service.js upsertPosts).
  likeCount: { type: Number, min: 0, default: null },
  commentCount: { type: Number, min: 0, default: null }, // Instagram comments / Threads replies
  statsUpdatedAt: { type: Date }, // when likeCount/commentCount were last read from the platform

  firstSeenAt: { type: Date, default: Date.now }, // when our app first stored it
  lastFetchedAt: { type: Date, default: Date.now }, // when a refresh last saw it
});

// NO DUPLICATES: the database itself refuses a second document with the same platform + post ID.
// The refresh logic uses upserts on this pair (feed.service.js).
postSchema.index({ platform: 1, platformPostId: 1 }, { unique: true });

// Speed up the feed query and its filters
postSchema.index({ createdAt: -1 });
// THE feed index (GET /api/posts): every feed query filters on accountId and sorts by { createdAt: -1, _id: -1 }.
// Because the index ends in the same order as the sort, MongoDB reads posts already in order and stops after
// one page (explain(): 20 documents read for page 1, instead of all of the user's posts + an in-memory sort).
// It also serves everything the older { accountId: 1, createdAt: -1 } index did.
postSchema.index({ accountId: 1, createdAt: -1, _id: -1 });
postSchema.index({ 'author.username': 1 });

export const Post = mongoose.model('Post', postSchema);
