import * as groupService from '../services/groupService.js';
import { getGroupBalanceSummary } from '../services/balanceService.js';
import { sendSuccess } from '../utils/apiResponse.js';

// `req.group` and `req.membership` are set by loadGroupMembership for /:groupId routes.

export async function listGroups(req, res) {
  const groups = await groupService.listGroupsForUser(req.user.id);
  sendSuccess(res, { groups });
}

export async function createGroup(req, res) {
  const group = await groupService.createGroup(req.user.id, req.validated.body);
  sendSuccess(res, { group }, { status: 201 });
}

export async function getGroup(req, res) {
  const group = await groupService.getGroupDetail(req.group, req.user.id);
  sendSuccess(res, { group });
}

export async function updateGroup(req, res) {
  const group = await groupService.updateGroup(req.group, req.user.id, req.validated.body);
  sendSuccess(res, { group });
}

export async function deleteGroup(req, res) {
  await groupService.deleteGroup(req.group);
  res.status(204).end();
}

export async function addMember(req, res) {
  const group = await groupService.addMember(req.group, req.user.id, req.validated.body.email);
  sendSuccess(res, { group }, { status: 201 });
}

export async function removeMember(req, res) {
  const actor = { id: req.user.id, role: req.membership.role };
  await groupService.removeMember(req.group, actor, req.validated.params.userId);
  res.status(204).end();
}

export async function getBalances(req, res) {
  const summary = await getGroupBalanceSummary(req.group);
  sendSuccess(res, summary);
}
