import { Group } from '../models/Group.js';
import { User } from '../models/User.js';
import { Expense } from '../models/Expense.js';
import { Settlement } from '../models/Settlement.js';
import { ApiError } from '../utils/ApiError.js';
import {
  GROUP_ROLES,
  MAX_GROUP_MEMBERS,
  PUBLIC_USER_FIELDS,
  SETTLEMENT_STATUS,
} from '../config/constants.js';
import { getNetBalances, getUserNetBalance, getUserNetByGroup } from './balanceService.js';

/** The groups a user belongs to, newest activity first, with their own balance in each. */
export async function listGroupsForUser(userId) {
  const groups = await Group.find({ 'members.user': userId }).sort({ updatedAt: -1 }).lean();
  const netByGroup = await getUserNetByGroup(
    userId,
    groups.map((g) => g._id),
  );

  return groups.map((group) => ({
    _id: group._id,
    name: group.name,
    description: group.description,
    memberCount: group.members.length,
    myRole: group.members.find((m) => String(m.user) === String(userId)).role,
    myNetPaise: netByGroup.get(String(group._id)),
    createdAt: group.createdAt,
    updatedAt: group.updatedAt,
  }));
}

export async function createGroup(userId, { name, description }) {
  const group = await Group.create({
    name,
    description,
    createdBy: userId,
    members: [{ user: userId, role: GROUP_ROLES.OWNER }],
  });
  return getGroupDetail(group, userId);
}

/** Group with members' public profiles and the requesting user's role. */
export async function getGroupDetail(group, userId) {
  await group.populate('members.user', PUBLIC_USER_FIELDS);
  const detail = group.toObject();
  detail.myRole = group.findMember(userId).role;
  return detail;
}

export async function updateGroup(group, userId, updates) {
  Object.assign(group, updates);
  await group.save();
  return getGroupDetail(group, userId);
}

/**
 * Deleting a group with unsettled balances would erase what people owe each other,
 * so it is only allowed once everyone is at zero.
 */
export async function deleteGroup(group) {
  const balances = await getNetBalances(group);
  if (balances.some((b) => b.netPaise !== 0)) {
    throw ApiError.conflict('Settle all balances before deleting this group');
  }

  // Delete the group first: if a later step fails, the leftover expenses are unreachable
  // (every route checks group membership) instead of the group losing its history.
  await Group.deleteOne({ _id: group._id });
  await Promise.all([
    Expense.deleteMany({ group: group._id }),
    Settlement.deleteMany({ group: group._id }),
  ]);
}

export async function addMember(group, actorId, email) {
  const user = await User.findOne({ email }).lean();
  if (!user) {
    throw ApiError.notFound('No FairShare account uses that email. Ask them to sign up first.');
  }
  // These checks give clear messages; the atomic update below is what actually enforces them.
  if (group.findMember(user._id)) {
    throw ApiError.conflict(`${user.name} is already in this group`);
  }
  if (group.members.length >= MAX_GROUP_MEMBERS) {
    throw ApiError.conflict(`A group can have at most ${MAX_GROUP_MEMBERS} members`);
  }

  // Check-and-add in one atomic update, so two requests at once (a double click) can't both
  // add the same person or push the group past the cap.
  const updated = await Group.findOneAndUpdate(
    {
      _id: group._id,
      'members.user': { $ne: user._id },
      [`members.${MAX_GROUP_MEMBERS - 1}`]: { $exists: false },
    },
    { $push: { members: { user: user._id, role: GROUP_ROLES.MEMBER } } },
    { returnDocument: 'after' },
  );
  if (!updated) {
    // Another request changed the group in the meantime; report what it changed.
    const current = await Group.findById(group._id);
    if (!current) throw ApiError.notFound('Group not found');
    if (current.findMember(user._id)) {
      throw ApiError.conflict(`${user.name} is already in this group`);
    }
    throw ApiError.conflict(`A group can have at most ${MAX_GROUP_MEMBERS} members`);
  }
  return getGroupDetail(updated, actorId);
}

/**
 * Owner removes a member, or a member leaves. Rules:
 *   - members may only remove themselves; the owner may remove anyone else
 *   - the owner can't leave (they can delete the group once it's settled)
 *   - nobody can leave with a non-zero balance, or the group's books would no longer balance
 */
export async function removeMember(group, actor, targetUserId) {
  const isSelf = String(actor.id) === String(targetUserId);
  if (!isSelf && actor.role !== GROUP_ROLES.OWNER) {
    throw ApiError.forbidden('Only the group owner can remove other members');
  }

  const target = group.findMember(targetUserId);
  if (!target) throw ApiError.notFound('That person is not a member of this group');
  if (target.role === GROUP_ROLES.OWNER) {
    throw ApiError.badRequest('The group owner cannot leave. Delete the group instead.');
  }

  const netPaise = await getUserNetBalance(group, targetUserId);
  if (netPaise !== 0) {
    throw ApiError.conflict(
      'This member has an unsettled balance. Settle up before removing them.',
      {
        netPaise,
      },
    );
  }

  // A pending payment involving them could never be confirmed or rejected after they leave.
  const pendingCount = await Settlement.countDocuments({
    group: group._id,
    status: SETTLEMENT_STATUS.PENDING,
    $or: [{ from: target.user }, { to: target.user }],
  });
  if (pendingCount > 0) {
    throw ApiError.conflict(
      'This member has a payment waiting for confirmation. Confirm, reject or remove it first.',
    );
  }

  // $pull removes just this member. Saving the whole list from `group` (loaded at the start
  // of the request) would also erase anyone added by another request in the meantime.
  await Group.updateOne({ _id: group._id }, { $pull: { members: { user: target.user } } });
}
