// OWNER: Member 3 (Members 1 and 2 create/update these documents after OAuth login)
// A social media account that a user has connected, plus the tokens needed to call that platform's API.
import mongoose from 'mongoose';

export const PLATFORMS = ['x', 'instagram'];

const linkedAccountSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    platform: { type: String, enum: PLATFORMS, required: true },
    platformUserId: { type: String, required: true }, // the user's ID on X / Instagram
    username: { type: String },
    displayName: { type: String },
    avatarUrl: { type: String },

    // Tokens are stored ENCRYPTED (utils/crypto.js) and are never sent to the frontend.
    // select: false means normal queries do not even load them; use .select('+accessToken') when needed.
    accessToken: { type: String, required: true, select: false },
    refreshToken: { type: String, select: false },
    tokenExpiresAt: { type: Date },

    // Sync bookkeeping used by the refresh logic
    lastSinceId: { type: String }, // X: newest post ID already stored, so we only fetch newer ones
    lastSyncedAt: { type: Date },
    needsReconnect: { type: Boolean, default: false }, // set when the token is revoked/expired
  },
  { timestamps: true }
);

// The same social account cannot be linked twice.
linkedAccountSchema.index({ platform: 1, platformUserId: 1 }, { unique: true });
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
