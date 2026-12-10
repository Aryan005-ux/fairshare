import mongoose from 'mongoose';
import { UPI_ID_PATTERN } from '../config/constants.js';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 50 },
    // `unique` creates a unique index: the database itself rejects duplicate emails,
    // which also covers two sign-ups racing each other.
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    // Never returned by queries unless explicitly requested with .select('+passwordHash').
    passwordHash: { type: String, required: true, select: false },
    // Optional UPI ID (e.g. name@okhdfc) so others can pay this user with one tap.
    upiId: { type: String, trim: true, match: UPI_ID_PATTERN, default: null },
  },
  {
    timestamps: true,
    versionKey: false,
    toJSON: {
      transform(_doc, ret) {
        delete ret.passwordHash;
        return ret;
      },
    },
  },
);

export const User = mongoose.model('User', userSchema);
