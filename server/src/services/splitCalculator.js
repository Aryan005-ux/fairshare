import { ApiError } from '../utils/ApiError.js';
import { MAX_SHARES_PER_PERSON, TOTAL_BASIS_POINTS } from '../config/constants.js';

/**
 * Turns "who takes part and how" into exact paise amounts that always add up to the total.
 *
 * Every split type except `exact` is a proportional split with different weights:
 *   equal      → every participant has weight 1
 *   percentage → weight = basis points (25% = 2500), must total 10,000
 *   shares     → weight = share count (2 shares pays twice as much as 1)
 *   itemized   → each bill item split equally among whoever had it, then tax and service
 *                split in proportion to what each person ordered
 *
 * Proportional splits rarely divide evenly (₹100 / 3). The leftover paise are handed out
 * with the largest remainder method, so the result is fair, exact and deterministic.
 */

/**
 * Splits `amount` into integer parts proportional to `weights`, summing exactly to `amount`.
 * Ties (equal remainders) are broken by `tieBreakKeys` so the same input always gives the same output.
 * Uses only integer arithmetic. When amount × weight could pass Number.MAX_SAFE_INTEGER (tax
 * spread over subtotals of up to ₹1 crore), the division is done with BigInt instead.
 */
export function allocateProportionally(amount, weights, tieBreakKeys) {
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  const exactInNumbers = amount * totalWeight <= Number.MAX_SAFE_INTEGER;

  const parts = weights.map((weight, index) => {
    if (exactInNumbers) {
      const scaled = amount * weight;
      return { index, base: Math.floor(scaled / totalWeight), remainder: scaled % totalWeight };
    }
    const scaled = BigInt(amount) * BigInt(weight);
    const total = BigInt(totalWeight);
    // Remainders are below totalWeight (at most ₹1 crore in paise), so they fit in a Number.
    return { index, base: Number(scaled / total), remainder: Number(scaled % total) };
  });

  let leftover = amount - parts.reduce((sum, p) => sum + p.base, 0);

  const byLargestRemainder = [...parts].sort(
    (a, b) =>
      b.remainder - a.remainder || tieBreakKeys[a.index].localeCompare(tieBreakKeys[b.index]),
  );
  for (const part of byLargestRemainder) {
    if (leftover === 0) break;
    part.base += 1;
    leftover -= 1;
  }

  return parts.map((p) => p.base);
}

function assertUniqueParticipants(participants) {
  const ids = participants.map((p) => p.user);
  if (new Set(ids).size !== ids.length) {
    throw ApiError.badRequest('Each person can appear only once in a split');
  }
}

function assertPositiveIntegers(participants, label, max = Number.MAX_SAFE_INTEGER) {
  const invalid = participants.some(
    (p) => !Number.isInteger(p.value) || p.value <= 0 || p.value > max,
  );
  if (invalid) {
    throw ApiError.badRequest(`Every participant needs a positive whole-number ${label}`);
  }
}

/**
 * An itemised bill, e.g. a restaurant receipt. Each item is split equally among the people
 * who shared it (largest remainder, so ₹100 between 3 is 33.34 + 33.33 + 33.33). Tax (GST)
 * and service charge are then spread in proportion to each person's item subtotal: whoever
 * ordered more pays more of the tax, exactly as it was charged on the bill.
 *
 * @param {number} amountPaise  the bill total: items + tax + service
 * @param {{ items: { name: string, amountPaise: number, sharedBy: string[] }[],
 *           taxPaise?: number, servicePaise?: number }} bill
 * @returns {{ user: string, amountPaise: number, value: number }[]}
 *          sorted by user id; value = the person's item subtotal before tax and service
 */
export function calculateItemizedSplits(amountPaise, { items, taxPaise = 0, servicePaise = 0 }) {
  if (!items?.length) throw ApiError.badRequest('Add at least one item from the bill');

  for (const item of items) {
    if (!Number.isInteger(item.amountPaise) || item.amountPaise <= 0) {
      throw ApiError.badRequest(`"${item.name}" needs a price above zero`);
    }
    // Not a list (e.g. a single id string) is treated like nobody chosen, not a crash.
    const ids = Array.isArray(item.sharedBy) ? item.sharedBy.map(String) : [];
    if (ids.length === 0) throw ApiError.badRequest(`Choose who shared "${item.name}"`);
    if (new Set(ids).size !== ids.length) {
      throw ApiError.badRequest(`Each person can appear only once on "${item.name}"`);
    }
  }
  for (const [label, value] of [
    ['Tax', taxPaise],
    ['Service charge', servicePaise],
  ]) {
    if (!Number.isInteger(value) || value < 0) {
      throw ApiError.badRequest(`${label} must be zero or a whole number of paise`);
    }
  }

  const itemsPaise = items.reduce((sum, item) => sum + item.amountPaise, 0);
  const billTotal = itemsPaise + taxPaise + servicePaise;
  if (billTotal !== amountPaise) {
    throw ApiError.badRequest(
      `Items, tax and service add up to ${billTotal} paise but the expense is ${amountPaise} paise`,
      { expected: amountPaise, actual: billTotal },
    );
  }

  const subtotals = new Map();
  for (const item of items) {
    const ids = item.sharedBy.map(String).sort();
    const parts = allocateProportionally(
      item.amountPaise,
      ids.map(() => 1),
      ids,
    );
    ids.forEach((id, i) => subtotals.set(id, (subtotals.get(id) ?? 0) + parts[i]));
  }

  const users = [...subtotals.keys()].sort();
  const extras = taxPaise + servicePaise;
  const extraShares =
    extras > 0
      ? allocateProportionally(
          extras,
          users.map((id) => subtotals.get(id)),
          users,
        )
      : users.map(() => 0);

  return users.map((user, i) => ({
    user,
    amountPaise: subtotals.get(user) + extraShares[i],
    value: subtotals.get(user),
  }));
}

/**
 * @param {number} amountPaise  total expense amount, positive integer
 * @param {'equal'|'exact'|'percentage'|'shares'|'itemized'} splitType
 * @param {{ user: string, value?: number }[]} participants
 *        value = paise (exact), basis points (percentage), share count (shares); ignored for equal
 * @param {object} [bill]  for itemized: see calculateItemizedSplits (participants are unused)
 * @returns {{ user: string, amountPaise: number, value: number|null }[]} sorted by user id
 */
export function calculateSplits(amountPaise, splitType, participants, bill) {
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
    throw ApiError.badRequest('Amount must be a positive whole number of paise');
  }
  if (splitType === 'itemized') return calculateItemizedSplits(amountPaise, bill ?? {});
  if (!participants?.length) {
    throw ApiError.badRequest('At least one participant is required');
  }
  assertUniqueParticipants(participants);

  // A stable order makes rounding deterministic no matter how the client ordered the list.
  const sorted = [...participants]
    .map((p) => ({ user: String(p.user), value: p.value }))
    .sort((a, b) => a.user.localeCompare(b.user));
  const userIds = sorted.map((p) => p.user);

  switch (splitType) {
    case 'equal': {
      const amounts = allocateProportionally(
        amountPaise,
        sorted.map(() => 1),
        userIds,
      );
      return sorted.map((p, i) => ({ user: p.user, amountPaise: amounts[i], value: null }));
    }

    case 'exact': {
      assertPositiveIntegers(sorted, 'amount');
      const total = sorted.reduce((sum, p) => sum + p.value, 0);
      if (total !== amountPaise) {
        throw ApiError.badRequest(
          `Exact amounts add up to ${total} paise but the expense is ${amountPaise} paise`,
          { expected: amountPaise, actual: total },
        );
      }
      return sorted.map((p) => ({ user: p.user, amountPaise: p.value, value: p.value }));
    }

    case 'percentage': {
      assertPositiveIntegers(sorted, 'percentage', TOTAL_BASIS_POINTS);
      const total = sorted.reduce((sum, p) => sum + p.value, 0);
      if (total !== TOTAL_BASIS_POINTS) {
        throw ApiError.badRequest(`Percentages must add up to 100% (got ${total / 100}%)`, {
          expected: TOTAL_BASIS_POINTS,
          actual: total,
        });
      }
      const amounts = allocateProportionally(
        amountPaise,
        sorted.map((p) => p.value),
        userIds,
      );
      return sorted.map((p, i) => ({ user: p.user, amountPaise: amounts[i], value: p.value }));
    }

    case 'shares': {
      assertPositiveIntegers(sorted, 'share count', MAX_SHARES_PER_PERSON);
      const amounts = allocateProportionally(
        amountPaise,
        sorted.map((p) => p.value),
        userIds,
      );
      return sorted.map((p, i) => ({ user: p.user, amountPaise: amounts[i], value: p.value }));
    }

    default:
      throw ApiError.badRequest(`Unknown split type "${splitType}"`);
  }
}
