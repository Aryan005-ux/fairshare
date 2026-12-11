import mongoose from 'mongoose';
import { Expense } from '../models/Expense.js';
import { Settlement } from '../models/Settlement.js';
import { User } from '../models/User.js';
import {
  PUBLIC_USER_FIELDS,
  SETTLEMENT_STATUS,
  UNCONFIRMED_STATUSES,
} from '../config/constants.js';
import { computeNetBalances, pairwiseDebts } from './ledger.js';
import { planSettlement } from './debtSimplifier.js';

/**
 * Balances are never stored. They are derived from expenses and settlements every time,
 * so they cannot drift out of sync when an expense is edited or deleted.
 * MongoDB does the heavy lifting: two aggregations reduce any number of expenses to
 * one row per (group, debtor, creditor) pair.
 */

const toObjectId = (id) => new mongoose.Types.ObjectId(String(id));

/** Pairwise debts for the given groups, as plain objects with string ids. */
async function aggregateLedger(groupIds) {
  const match = { group: { $in: groupIds.map(toObjectId) } };

  const [expenseRows, settlementRows] = await Promise.all([
    Expense.aggregate([
      { $match: match },
      { $unwind: '$splits' },
      // The payer's own share is a debt to themselves: it doesn't affect anyone's balance.
      { $match: { $expr: { $ne: ['$splits.user', '$paidBy'] } } },
      {
        $group: {
          _id: { group: '$group', debtor: '$splits.user', creditor: '$paidBy' },
          amountPaise: { $sum: '$splits.amountPaise' },
        },
      },
    ]),
    Settlement.aggregate([
      // Pending and rejected payments don't move money until the receiver confirms them.
      { $match: { ...match, status: { $nin: UNCONFIRMED_STATUSES } } },
      {
        $group: {
          _id: { group: '$group', from: '$from', to: '$to' },
          amountPaise: { $sum: '$amountPaise' },
        },
      },
    ]),
  ]);

  return {
    expenseDebts: expenseRows.map(({ _id, amountPaise }) => ({
      group: String(_id.group),
      debtor: String(_id.debtor),
      creditor: String(_id.creditor),
      amountPaise,
    })),
    settlements: settlementRows.map(({ _id, amountPaise }) => ({
      group: String(_id.group),
      from: String(_id.from),
      to: String(_id.to),
      amountPaise,
    })),
  };
}

const memberIdsOf = (group) => group.members.map((m) => String(m.user?._id ?? m.user));

/** Net balance per user in one group (plain ids). Includes every current member. */
export async function getNetBalances(group) {
  const { expenseDebts, settlements } = await aggregateLedger([group._id]);
  return computeNetBalances(expenseDebts, settlements, memberIdsOf(group));
}

export async function getUserNetBalance(group, userId) {
  const balances = await getNetBalances(group);
  return balances.find((b) => b.user === String(userId))?.netPaise ?? 0;
}

/**
 * Everything the Balances tab needs: each person's net position, the simplified
 * list of payments, and how many payments simplification saved.
 */
export async function getGroupBalanceSummary(group) {
  const [{ expenseDebts, settlements }, pending] = await Promise.all([
    aggregateLedger([group._id]),
    Settlement.find({ group: group._id, status: SETTLEMENT_STATUS.PENDING })
      .sort({ createdAt: -1 })
      .select('from to amountPaise note date createdAt')
      .lean(),
  ]);
  const memberIds = memberIdsOf(group);

  // Former members can only have left with a zero balance, so they are hidden here.
  const balances = computeNetBalances(expenseDebts, settlements, memberIds).filter(
    (b) => b.netPaise !== 0 || memberIds.includes(b.user),
  );
  const { payments, provablyMinimal } = planSettlement(balances);
  const debts = pairwiseDebts(expenseDebts, settlements);

  const userIds = [
    ...balances.map((b) => b.user),
    ...pending.flatMap((p) => [p.from, p.to]),
    ...debts.flatMap((d) => [d.from, d.to]),
  ];
  const users = await User.find({ _id: { $in: userIds } })
    .select(PUBLIC_USER_FIELDS)
    .lean();
  const userById = new Map(users.map((u) => [String(u._id), u]));

  return {
    balances: balances
      .map((b) => ({ user: userById.get(b.user), netPaise: b.netPaise }))
      .sort((a, b) => b.netPaise - a.netPaise),
    suggestedPayments: payments.map((p) => ({
      from: userById.get(p.from),
      to: userById.get(p.to),
      amountPaise: p.amountPaise,
    })),
    // Who owes whom before simplification: the "before" picture of the Settle map.
    pairwiseDebts: debts.map((d) => ({
      from: userById.get(d.from),
      to: userById.get(d.to),
      amountPaise: d.amountPaise,
    })),
    // Recorded by the payer, waiting for the receiver: shown so nobody pays twice.
    pendingPayments: pending.map((p) => ({
      _id: p._id,
      from: userById.get(String(p.from)),
      to: userById.get(String(p.to)),
      amountPaise: p.amountPaise,
      note: p.note,
      date: p.date,
    })),
    stats: {
      paymentsWithoutSimplification: debts.length,
      paymentsWithSimplification: payments.length,
      // True when the exact search ran, so no plan with fewer payments exists.
      provablyMinimal,
    },
  };
}

/** The given user's net balance in each of the given groups: Map<groupId, netPaise>. */
export async function getUserNetByGroup(userId, groupIds) {
  const result = new Map(groupIds.map((id) => [String(id), 0]));
  if (groupIds.length === 0) return result;

  const { expenseDebts, settlements } = await aggregateLedger(groupIds);
  for (const groupId of result.keys()) {
    const balances = computeNetBalances(
      expenseDebts.filter((d) => d.group === groupId),
      settlements.filter((s) => s.group === groupId),
    );
    result.set(groupId, balances.find((b) => b.user === String(userId))?.netPaise ?? 0);
  }
  return result;
}
