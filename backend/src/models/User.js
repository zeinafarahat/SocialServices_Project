// OWNER: Member 3
// One person using our app. A user can link one Threads account and one Instagram account
// (see LinkedAccount). The session cookie stores this user's _id.
import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    displayName: { type: String, required: true, trim: true },
    avatarUrl: { type: String },
  },
  { timestamps: true } // adds createdAt / updatedAt automatically
);

export const User = mongoose.model('User', userSchema);
