import { utcToday } from '../utils/dates.js';
import { Settlement } from '../models/Settlement.js';
import { ApiError } from '../utils/ApiError.js';
import { GROUP_ROLES } from '../config/constants.js';
import { assertAreMembers, assertInvolvedStillMembers, touchGroup } from './groupRules.js';

const populateSettlement = (query) =>
  query.populate('from', 'name').populate('to', 'name').populate('createdBy', 'name');

export async function listSettlements(group, { page, limit }) {
  const filter = { group: group._id };
  const [settlements, total] = await Promise.all([
    populateSettlement(
      Settlement.find(filter)
        .sort({ date: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
    ).lean(),
    Settlement.countDocuments(filter),
  ]);
  return { settlements, meta: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

/**
 * Only the payer or the receiver can record a payment, so one member can't
 * wipe out a debt between two other people.
 */
export async function createSettlement(group, actorId, { from, to, amountPaise, note, date }) {
  assertAreMembers(group, [from, to]);
  if (String(actorId) !== from && String(actorId) !== to) {
    throw ApiError.forbidden('You can only record payments that you made or received');
  }

  const settlement = await Settlement.create({
    group: group._id,
    from,
    to,
    amountPaise,
    note,
    date: date ?? utcToday(),
    createdBy: actorId,
  });
  await touchGroup(group._id);
  return populateSettlement(Settlement.findById(settlement._id)).lean();
}

export async function deleteSettlement(group, actor, settlementId) {
  const settlement = await Settlement.findOne({ _id: settlementId, group: group._id });
  if (!settlement) throw ApiError.notFound('Payment not found');
  // Either person in the payment may remove it: the payer to undo a mistake, and the receiver
  // to dispute money they never got. (The creator is always one of the two.) The owner may
  // remove any payment.
  const isParty = [settlement.from, settlement.to].some((id) => String(id) === String(actor.id));
  if (!isParty && actor.role !== GROUP_ROLES.OWNER) {
    throw ApiError.forbidden(
      'Only the two people in this payment, or the group owner, can remove it',
    );
  }
  assertInvolvedStillMembers(group, [settlement.from, settlement.to]);

  await settlement.deleteOne();
  await touchGroup(group._id);
}
