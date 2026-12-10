import mongoose from 'mongoose';
import { GROUP_ROLES, MAX_GROUP_MEMBERS } from '../config/constants.js';

const { ObjectId } = mongoose.Schema.Types;

/**
 * Members are embedded, not stored in a separate collection, because the list is small
 * (capped at 50), always read together with the group, and never queried on its own,
 * except "which groups is this user in?", which the index on members.user answers.
 */
const memberSchema = new mongoose.Schema(
  {
    user: { type: ObjectId, ref: 'User', required: true },
    role: { type: String, enum: Object.values(GROUP_ROLES), default: GROUP_ROLES.MEMBER },
    joinedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const groupSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 60 },
    description: { type: String, trim: true, maxlength: 200, default: '' },
    createdBy: { type: ObjectId, ref: 'User', required: true },
    members: {
      type: [memberSchema],
      validate: {
        validator: (members) => members.length >= 1 && members.length <= MAX_GROUP_MEMBERS,
        message: `A group must have between 1 and ${MAX_GROUP_MEMBERS} members`,
      },
    },
  },
  { timestamps: true, versionKey: false },
);

// "Groups I belong to": one indexed lookup instead of a collection scan.
groupSchema.index({ 'members.user': 1, updatedAt: -1 });

groupSchema.methods.findMember = function findMember(userId) {
  const id = String(userId);
  // Works whether `members.user` is an ObjectId or a populated user document.
  return this.members.find((m) => String(m.user?._id ?? m.user) === id) ?? null;
};

export const Group = mongoose.model('Group', groupSchema);
