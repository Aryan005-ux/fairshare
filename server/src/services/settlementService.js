import { utcToday } from '../utils/dates.js';
import { Settlement } from '../models/Settlement.js';
import { ApiError } from '../utils/ApiError.js';
import { GROUP_ROLES, SETTLEMENT_STATUS } from '../config/constants.js';
import { assertAreMembers, assertInvolvedStillMembers, touchGroup } from './groupRules.js';

// Payments recorded before statuses existed were always counted, so they read as confirmed.
const withStatus = (settlement) => ({
  ...settlement,
  status: settlement.status ?? SETTLEMENT_STATUS.CONFIRMED,
});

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
  return {
    settlements: settlements.map(withStatus),
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

/**
 * Only the payer or the receiver can record a payment, so one member can't
 * wipe out a debt between two other people.
 *
 * Saying "I got paid" is enough: a payment recorded by the receiver counts at once. A payment
 * recorded by the payer is a claim the app can't check (UPI apps don't report back to a
 * website), so it stays pending, and changes nobody's balance, until the receiver confirms it.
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
    status: String(actorId) === to ? SETTLEMENT_STATUS.CONFIRMED : SETTLEMENT_STATUS.PENDING,
  });
  await touchGroup(group._id);
  return populateSettlement(Settlement.findById(settlement._id)).lean();
}

/**
 * The receiver confirms a pending payment (it now counts) or rejects it ("I never got this").
 * The update only matches a payment that is still pending and addressed to this user, so two
 * responses sent at once can't both apply.
 */
export async function respondToSettlement(group, actorId, settlementId, status) {
  // The route validates this too; checked here as well so no caller can store any other value.
  if (status !== SETTLEMENT_STATUS.CONFIRMED && status !== SETTLEMENT_STATUS.REJECTED) {
    throw ApiError.badRequest('A payment can only be confirmed or rejected');
  }
  const updated = await Settlement.findOneAndUpdate(
    { _id: settlementId, group: group._id, to: actorId, status: SETTLEMENT_STATUS.PENDING },
    { $set: { status, respondedAt: new Date() } },
    { returnDocument: 'after', runValidators: true },
  );

  if (!updated) {
    const settlement = await Settlement.findOne({ _id: settlementId, group: group._id }).lean();
    if (!settlement) throw ApiError.notFound('Payment not found');
    if (String(settlement.to) !== String(actorId)) {
      throw ApiError.forbidden('Only the person who received this payment can confirm it');
    }
    throw ApiError.conflict(`This payment has already been ${withStatus(settlement).status}`);
  }

  await touchGroup(group._id);
  return populateSettlement(Settlement.findById(updated._id)).lean();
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
