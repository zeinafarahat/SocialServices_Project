// OWNER: Member 3 (the login flows create/update these documents)
// A social media account that a user has connected, plus the tokens needed to call that platform's API.
import mongoose from 'mongoose';

// Bluesky and Pixelfed both have FREE APIs that give the user's HOME feed (posts from people they follow)
// and their own posts. (Threads/Instagram only ever gave the user's own posts, never the home feed.)
export const PLATFORMS = ['bluesky', 'pixelfed'];

const linkedAccountSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    platform: { type: String, enum: PLATFORMS, required: true },
    // The account's permanent ID: a Bluesky DID ("did:plc:...") or the Pixelfed account ID on its server.
    platformUserId: { type: String, required: true },
    username: { type: String }, // Bluesky handle ("zeina.bsky.social") or Pixelfed username
    displayName: { type: String },
    avatarUrl: { type: String },
    profileUrl: { type: String }, // link to the profile on the platform's website

    // WHICH SERVER the account lives on. Both platforms are decentralized:
    //   Bluesky:  the user's PDS (Personal Data Server), e.g. https://morel.us-east.host.bsky.network
    //   Pixelfed: the instance, e.g. https://pixelfed.social
    // Every API call for this account goes to this server.
    instanceUrl: { type: String, required: true },

    // Tokens are stored ENCRYPTED (utils/crypto.js) and are never sent to the frontend.
    // select: false means normal queries do not even load them; use .select('+accessToken') when needed.
    accessToken: { type: String, required: true, select: false },
    refreshToken: { type: String, select: false },
    tokenExpiresAt: { type: Date }, // when the ACCESS token expires (Bluesky: ~2 hours, refreshed automatically)

    // Sync bookkeeping used by the refresh logic
    lastSyncedAt: { type: Date }, // when the last successful refresh of this account started (shown in the UI)
    needsReconnect: { type: Boolean, default: false }, // set when the login is revoked/expired
  },
  { timestamps: true }
);

// The same social account cannot be linked twice.
// (A Pixelfed ID is only unique on its own server, so the server is part of the key.)
linkedAccountSchema.index({ platform: 1, instanceUrl: 1, platformUserId: 1 }, { unique: true });
linkedAccountSchema.index({ userId: 1 });

// Extra safety: even if tokens were loaded, strip them whenever a document is turned into JSON.
linkedAccountSchema.set('toJSON', {
  transform: (_doc, ret) => {
    delete ret.accessToken;
    delete ret.refreshToken;
    return ret;
  },
});

export const LinkedAccount = mongoose.model('LinkedAccount', linkedAccountSchema);
