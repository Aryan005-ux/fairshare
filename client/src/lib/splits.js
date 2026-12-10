import { formatINR, percentToBasisPoints, rupeesToPaise } from './money.js';

/**
 * Live split preview for the expense form.
 *
 * The server is the source of truth: it recalculates and validates every split.
 * This mirrors its algorithm (same largest-remainder rounding, same ordering by user id)
 * so the amounts shown while typing are exactly what will be saved.
 */

export const SPLIT_TYPE_OPTIONS = [
  { value: 'equal', label: 'Equally' },
  { value: 'exact', label: 'Exact amounts' },
  { value: 'percentage', label: 'Percentages' },
  { value: 'shares', label: 'Shares' },
];

const TOTAL_BASIS_POINTS = 10_000;
const MAX_SHARES = 1_000;

/** Same algorithm as server/src/services/splitCalculator.js. */
export function allocateProportionally(amount, weights, tieBreakKeys) {
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  const parts = weights.map((weight, index) => ({
    index,
    base: Math.floor((amount * weight) / totalWeight),
    remainder: (amount * weight) % totalWeight,
  }));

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

/** Converts what the user typed in one row into the API's numeric `value`, or null if invalid. */
function parseRowValue(splitType, raw) {
  if (splitType === 'exact') {
    const paise = rupeesToPaise(raw);
    return paise > 0 ? paise : null;
  }
  if (splitType === 'percentage') {
    const basisPoints = percentToBasisPoints(raw);
    return basisPoints > 0 && basisPoints <= TOTAL_BASIS_POINTS ? basisPoints : null;
  }
  if (splitType === 'shares') {
    const shares = Number(raw);
    return /^\d+$/.test(String(raw).trim()) && shares >= 1 && shares <= MAX_SHARES ? shares : null;
  }
  return null;
}

/**
 * @param {object} input
 * @param {number|null} input.amountPaise  total, or null while the amount field is invalid
 * @param {'equal'|'exact'|'percentage'|'shares'} input.splitType
 * @param {{ userId: string, included: boolean, value: string }[]} input.rows
 * @returns {{
 *   amounts: Record<string, number>,          per-user preview in paise
 *   participants: { user: string, value?: number }[],  API payload
 *   error: string | null,                     why the split can't be saved yet
 *   status: string | null                     progress hint, e.g. "₹20.00 left to assign"
 * }}
 */
export function computeSplit({ amountPaise, splitType, rows }) {
  const result = { amounts: {}, participants: [], error: null, status: null };

  const included = rows
    .filter((row) => row.included)
    .sort((a, b) => a.userId.localeCompare(b.userId));

  if (included.length === 0) {
    result.error = 'Choose at least one person to split with';
    return result;
  }

  if (splitType === 'equal') {
    result.participants = included.map((row) => ({ user: row.userId }));
    if (!amountPaise) {
      result.error = 'Enter the total amount';
      return result;
    }
    const amounts = allocateProportionally(
      amountPaise,
      included.map(() => 1),
      included.map((row) => row.userId),
    );
    included.forEach((row, i) => (result.amounts[row.userId] = amounts[i]));
    return result;
  }

  const values = included.map((row) => parseRowValue(splitType, row.value));
  result.participants = included.map((row, i) => ({ user: row.userId, value: values[i] }));

  if (values.some((value) => value === null)) {
    const what = {
      exact: 'an amount',
      percentage: 'a percentage',
      shares: 'a whole number of shares',
    };
    result.error = `Enter ${what[splitType]} for everyone selected`;
    return result;
  }
  if (!amountPaise) {
    result.error = 'Enter the total amount';
    return result;
  }

  if (splitType === 'exact') {
    included.forEach((row, i) => (result.amounts[row.userId] = values[i]));
    const difference = amountPaise - values.reduce((sum, v) => sum + v, 0);
    if (difference > 0) result.error = `${formatINR(difference)} left to assign`;
    if (difference < 0) result.error = `${formatINR(-difference)} more than the total`;
    if (difference === 0) result.status = 'Amounts match the total';
    return result;
  }

  if (splitType === 'percentage') {
    const total = values.reduce((sum, v) => sum + v, 0);
    if (total !== TOTAL_BASIS_POINTS) {
      result.error = `Percentages add up to ${total / 100}% (need 100%)`;
      return result;
    }
    result.status = 'Adds up to 100%';
  }

  const amounts = allocateProportionally(
    amountPaise,
    values,
    included.map((row) => row.userId),
  );
  included.forEach((row, i) => (result.amounts[row.userId] = amounts[i]));
  if (splitType === 'shares') {
    result.status = `${values.reduce((sum, v) => sum + v, 0)} shares in total`;
  }
  return result;
}
