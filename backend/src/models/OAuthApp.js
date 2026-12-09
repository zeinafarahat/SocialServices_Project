// OWNER: Member 3
// Our app's OAuth "client" registration on ONE Pixelfed server.
//
// Why this exists: Pixelfed is decentralized. There is no single developer dashboard where we create
// one app with one client ID. Instead, the first time a user logs in through a server (e.g. pixelfed.social),
// our backend registers itself there (POST /api/v1/apps) and gets a client ID + secret for THAT server.
// We save them here and reuse them for every later login through the same server.
import mongoose from 'mongoose';

const oauthAppSchema = new mongoose.Schema(
  {
    platform: { type: String, enum: ['pixelfed'], required: true },
    instanceUrl: { type: String, required: true }, // e.g. https://pixelfed.social
    clientId: { type: String, required: true },
    clientSecret: { type: String, required: true, select: false }, // ENCRYPTED with utils/crypto.js
    redirectUri: { type: String, required: true }, // must match exactly in the login and token requests
    scopes: { type: String, required: true },
  },
  { timestamps: true }
);

// One registration per server and callback URL (a changed PIXELFED_CALLBACK_URL registers again).
oauthAppSchema.index({ platform: 1, instanceUrl: 1, redirectUri: 1 }, { unique: true });

export const OAuthApp = mongoose.model('OAuthApp', oauthAppSchema);
