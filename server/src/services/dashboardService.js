import { Group } from '../models/Group.js';
import { Expense } from '../models/Expense.js';
import { Settlement } from '../models/Settlement.js';
import { getUserNetByGroup } from './balanceService.js';
import { SETTLEMENT_STATUS } from '../config/constants.js';

const RECENT_ACTIVITY_LIMIT = 10;
const PENDING_CONFIRMATIONS_LIMIT = 20;

/** Totals across all of a user's groups, plus their most recent activity. */
export async function getDashboardSummary(userId) {
  const groups = await Group.find({ 'members.user': userId }).select('_id').lean();
  const groupIds = groups.map((g) => g._id);

  const [netByGroup, expenses, settlements, toConfirm] = await Promise.all([
    getUserNetByGroup(userId, groupIds),
    Expense.find({ group: { $in: groupIds } })
      .sort({ createdAt: -1 })
      .limit(RECENT_ACTIVITY_LIMIT)
      .populate('group', 'name')
      .populate('paidBy', 'name')
      .lean(),
    Settlement.find({ group: { $in: groupIds } })
      .sort({ createdAt: -1 })
      .limit(RECENT_ACTIVITY_LIMIT)
      .populate('group', 'name')
      .populate('from', 'name')
      .populate('to', 'name')
      .lean(),
    // Payments other members say they made to this user, waiting for a yes or no.
    Settlement.find({
      group: { $in: groupIds },
      to: userId,
      status: SETTLEMENT_STATUS.PENDING,
    })
      .sort({ createdAt: -1 })
      .limit(PENDING_CONFIRMATIONS_LIMIT)
      .populate('group', 'name')
      .populate('from', 'name')
      .lean(),
  ]);

  const nets = [...netByGroup.values()];
  const youAreOwedPaise = nets.filter((n) => n > 0).reduce((sum, n) => sum + n, 0);
  const youOwePaise = nets.filter((n) => n < 0).reduce((sum, n) => sum - n, 0);

  // Merge the two newest-first lists and keep the overall newest entries.
  const recentActivity = [
    ...expenses.map((e) => ({
      type: 'expense',
      _id: e._id,
      group: e.group,
      description: e.description,
      amountPaise: e.amountPaise,
      paidBy: e.paidBy,
      myShare: e.splits.find((s) => String(s.user) === String(userId))?.amountPaise ?? 0,
      date: e.date,
      createdAt: e.createdAt,
    })),
    ...settlements.map((s) => ({
      type: 'settlement',
      _id: s._id,
      group: s.group,
      from: s.from,
      to: s.to,
      amountPaise: s.amountPaise,
      status: s.status ?? SETTLEMENT_STATUS.CONFIRMED,
      date: s.date,
      createdAt: s.createdAt,
    })),
  ]
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, RECENT_ACTIVITY_LIMIT);

  return {
    totals: { youAreOwedPaise, youOwePaise, netPaise: youAreOwedPaise - youOwePaise },
    groupCount: groupIds.length,
    recentActivity,
    pendingConfirmations: toConfirm.map((s) => ({
      _id: s._id,
      group: s.group,
      from: s.from,
      amountPaise: s.amountPaise,
      note: s.note,
      date: s.date,
    })),
  };
}
