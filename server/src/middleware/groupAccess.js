import { Group } from '../models/Group.js';
import { ApiError } from '../utils/ApiError.js';
import { isObjectIdString } from '../validators/common.js';
import { GROUP_ROLES } from '../config/constants.js';

/**
 * Runs before every /groups/:groupId/... route.
 * Loads the group once and checks membership, so no route handler can forget the check.
 *   - invalid id     → 400
 *   - no such group  → 404
 *   - not a member   → 403
 */
export async function loadGroupMembership(req, _res, next) {
  const { groupId } = req.params;
  if (!isObjectIdString(groupId)) throw ApiError.badRequest('Invalid group id');

  const group = await Group.findById(groupId);
  if (!group) throw ApiError.notFound('Group not found');

  const membership = group.findMember(req.user.id);
  if (!membership) throw ApiError.forbidden('You are not a member of this group');

  req.group = group;
  req.membership = membership;
  next();
}

export function requireGroupOwner(req, _res, next) {
  if (req.membership?.role !== GROUP_ROLES.OWNER) {
    throw ApiError.forbidden('Only the group owner can do this');
  }
  next();
}
