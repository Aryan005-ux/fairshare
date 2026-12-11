import { utcToday } from '../utils/dates.js';
import { Expense } from '../models/Expense.js';
import { ApiError } from '../utils/ApiError.js';
import { calculateSplits } from './splitCalculator.js';
import {
  assertAreMembers,
  assertCanModify,
  assertInvolvedStillMembers,
  touchGroup,
} from './groupRules.js';

const populateExpense = (query) =>
  query.populate('paidBy', 'name').populate('splits.user', 'name').populate('createdBy', 'name');

/** Validates membership, resolves the split into paise, and returns the fields to store. */
function buildExpenseFields(group, input) {
  const { description, amountPaise, paidBy, splitType, participants, category, date } = input;
  const itemized = splitType === 'itemized';
  const bill = itemized
    ? { items: input.items, taxPaise: input.taxPaise ?? 0, servicePaise: input.servicePaise ?? 0 }
    : undefined;
  const involved = itemized
    ? bill.items.flatMap((item) => item.sharedBy)
    : participants.map((p) => p.user);
  assertAreMembers(group, [paidBy, ...involved]);

  return {
    description,
    amountPaise,
    paidBy,
    splitType,
    splits: calculateSplits(amountPaise, splitType, participants, bill),
    // Undefined removes them when an itemised expense is edited into another split type.
    items: bill?.items,
    taxPaise: bill?.taxPaise,
    servicePaise: bill?.servicePaise,
    category,
    date: date ?? utcToday(),
  };
}

async function findExpenseInGroup(group, expenseId) {
  // Scoping by group stops a member of group A from touching group B's expense by id.
  const expense = await Expense.findOne({ _id: expenseId, group: group._id });
  if (!expense) throw ApiError.notFound('Expense not found');
  return expense;
}

const involvedUsers = (expense) => [expense.paidBy, ...expense.splits.map((s) => s.user)];

export async function listExpenses(group, { page, limit, category }) {
  const filter = { group: group._id };
  if (category) filter.category = category;

  const [expenses, total] = await Promise.all([
    populateExpense(
      Expense.find(filter)
        .sort({ date: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
    ).lean(),
    Expense.countDocuments(filter),
  ]);

  return { expenses, meta: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

export async function createExpense(group, actorId, input) {
  const expense = await Expense.create({
    ...buildExpenseFields(group, input),
    group: group._id,
    createdBy: actorId,
  });
  await touchGroup(group._id);
  return populateExpense(Expense.findById(expense._id)).lean();
}

/** Full replacement (PUT): the split is recalculated from the new input. */
export async function replaceExpense(group, actor, expenseId, input) {
  const expense = await findExpenseInGroup(group, expenseId);
  assertCanModify(expense, actor);
  assertInvolvedStillMembers(group, involvedUsers(expense));

  expense.set(buildExpenseFields(group, input));
  await expense.save();
  await touchGroup(group._id);
  return populateExpense(Expense.findById(expense._id)).lean();
}

export async function deleteExpense(group, actor, expenseId) {
  const expense = await findExpenseInGroup(group, expenseId);
  assertCanModify(expense, actor);
  assertInvolvedStillMembers(group, involvedUsers(expense));

  await expense.deleteOne();
  await touchGroup(group._id);
}
