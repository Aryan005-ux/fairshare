import { ApiError } from '../utils/ApiError.js';
import { MAX_SHARES_PER_PERSON, TOTAL_BASIS_POINTS } from '../config/constants.js';

/**
 * Turns "who takes part and how" into exact paise amounts that always add up to the total.
 *
 * Every split type except `exact` is a proportional split with different weights:
 *   equal      → every participant has weight 1
 *   percentage → weight = basis points (25% = 2500), must total 10,000
 *   shares     → weight = share count (2 shares pays twice as much as 1)
 *
 * Proportional splits rarely divide evenly (₹100 / 3). The leftover paise are handed out
 * with the largest remainder method, so the result is fair, exact and deterministic.
 */

/**
 * Splits `amount` into integer parts proportional to `weights`, summing exactly to `amount`.
 * Ties (equal remainders) are broken by `tieBreakKeys` so the same input always gives the same output.
 * Uses only integer arithmetic: amount * weight stays well below Number.MAX_SAFE_INTEGER.
 */
export function allocateProportionally(amount, weights, tieBreakKeys) {
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);

  const parts = weights.map((weight, index) => {
    const scaled = amount * weight;
    return {
      index,
      base: Math.floor(scaled / totalWeight),
      remainder: scaled % totalWeight,
    };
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
 * @param {number} amountPaise  total expense amount, positive integer
 * @param {'equal'|'exact'|'percentage'|'shares'} splitType
 * @param {{ user: string, value?: number }[]} participants
 *        value = paise (exact), basis points (percentage), share count (shares); ignored for equal
 * @returns {{ user: string, amountPaise: number, value: number|null }[]} sorted by user id
 */
export function calculateSplits(amountPaise, splitType, participants) {
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
    throw ApiError.badRequest('Amount must be a positive whole number of paise');
  }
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
