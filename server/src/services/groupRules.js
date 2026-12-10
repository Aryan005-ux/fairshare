import { Group } from '../models/Group.js';
import { ApiError } from '../utils/ApiError.js';
import { GROUP_ROLES } from '../config/constants.js';

/** Rules shared by expenses and settlements. */

/** New entries may only reference current members. */
export function assertAreMembers(group, userIds) {
  const outsiders = [...new Set(userIds.map(String))].filter((id) => !group.findMember(id));
  if (outsiders.length > 0) {
    throw ApiError.badRequest('Everyone involved must be a member of this group', {
      nonMembers: outsiders,
    });
  }
}

/**
 * Editing or deleting an entry that involves someone who has since left would give a
 * non-member a balance that nobody can settle, so it is blocked.
 */
export function assertInvolvedStillMembers(group, userIds) {
  const departed = userIds.map(String).filter((id) => !group.findMember(id));
  if (departed.length > 0) {
    throw ApiError.conflict(
      'This entry involves someone who has left the group, so it can no longer be changed',
    );
  }
}

/** The person who created an entry, or the group owner, may change it. */
export function assertCanModify(entry, actor) {
  const isCreator = String(entry.createdBy) === String(actor.id);
  if (!isCreator && actor.role !== GROUP_ROLES.OWNER) {
    throw ApiError.forbidden('Only the person who added this, or the group owner, can change it');
  }
}

/** Bumps the group's updatedAt so "most recently active" ordering reflects new entries. */
export async function touchGroup(groupId) {
  await Group.updateOne({ _id: groupId }, { $set: { updatedAt: new Date() } });
}
