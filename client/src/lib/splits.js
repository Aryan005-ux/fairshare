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
  { value: 'itemized', label: 'Itemised bill' },
];

const TOTAL_BASIS_POINTS = 10_000;
const MAX_SHARES = 1_000;

/** Same algorithm as server/src/services/splitCalculator.js, including its BigInt fallback. */
export function allocateProportionally(amount, weights, tieBreakKeys) {
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  const exactInNumbers = amount * totalWeight <= Number.MAX_SAFE_INTEGER;
  const parts = weights.map((weight, index) => {
    if (exactInNumbers) {
      return {
        index,
        base: Math.floor((amount * weight) / totalWeight),
        remainder: (amount * weight) % totalWeight,
      };
    }
    const scaled = BigInt(amount) * BigInt(weight);
    const total = BigInt(totalWeight);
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

/** An optional rupee field (tax, service): blank means zero. Returns paise or null if invalid. */
const optionalPaise = (raw) => (String(raw ?? '').trim() === '' ? 0 : rupeesToPaise(raw));

/**
 * Live preview of an itemised bill, mirroring calculateItemizedSplits on the server: each item
 * split equally among who had it, then tax and service in proportion to each person's subtotal.
 *
 * @param {object} input
 * @param {{ name: string, amount: string, sharedBy: string[] }[]} input.items  as typed
 * @param {string} input.tax      GST in rupees, may be blank
 * @param {string} input.service  service charge in rupees, may be blank
 * @returns {{
 *   amounts: Record<string, number>,    each person's total share in paise
 *   subtotals: Record<string, number>,  each person's items before tax and service
 *   itemsPaise: number, taxPaise: number, servicePaise: number, totalPaise: number,
 *   payload: { items: object[], taxPaise: number, servicePaise: number } | null,
 *   error: string | null,
 *   status: string | null
 * }}
 */
export function computeItemizedSplit({ items, tax, service }) {
  const result = {
    amounts: {},
    subtotals: {},
    itemsPaise: 0,
    taxPaise: 0,
    servicePaise: 0,
    totalPaise: 0,
    payload: null,
    error: null,
    status: null,
  };

  const parsed = items.map((item) => ({
    name: item.name.trim(),
    amountPaise: rupeesToPaise(item.amount),
    sharedBy: item.sharedBy,
  }));
  const taxPaise = optionalPaise(tax);
  const servicePaise = optionalPaise(service);
  const validPrices = parsed.filter((item) => item.amountPaise > 0);
  result.itemsPaise = validPrices.reduce((sum, item) => sum + item.amountPaise, 0);
  result.taxPaise = taxPaise ?? 0;
  result.servicePaise = servicePaise ?? 0;
  result.totalPaise = result.itemsPaise + result.taxPaise + result.servicePaise;

  if (parsed.length === 0) {
    result.error = 'Add at least one item from the bill';
    return result;
  }
  const unpriced = parsed.findIndex((item) => !(item.amountPaise > 0));
  if (unpriced !== -1) {
    result.error = `Enter a price for ${parsed[unpriced].name ? `"${parsed[unpriced].name}"` : `item ${unpriced + 1}`}`;
    return result;
  }
  const unnamed = parsed.findIndex((item) => !item.name);
  if (unnamed !== -1) {
    result.error = `Give item ${unnamed + 1} a name`;
    return result;
  }
  const unshared = parsed.find((item) => item.sharedBy.length === 0);
  if (unshared) {
    result.error = `Choose who had "${unshared.name}"`;
    return result;
  }
  if (taxPaise === null || servicePaise === null) {
    result.error = 'Use a number like 45 or 45.50 for tax and service';
    return result;
  }
  if (result.totalPaise > 1_000_000_000) {
    result.error = 'The bill is more than ₹1 crore';
    return result;
  }

  for (const item of parsed) {
    const ids = [...item.sharedBy].sort();
    const parts = allocateProportionally(
      item.amountPaise,
      ids.map(() => 1),
      ids,
    );
    ids.forEach((id, i) => (result.subtotals[id] = (result.subtotals[id] ?? 0) + parts[i]));
  }
  const users = Object.keys(result.subtotals).sort();
  const extras = taxPaise + servicePaise;
  const extraShares =
    extras > 0
      ? allocateProportionally(
          extras,
          users.map((id) => result.subtotals[id]),
          users,
        )
      : users.map(() => 0);
  users.forEach((id, i) => (result.amounts[id] = result.subtotals[id] + extraShares[i]));

  result.payload = { items: parsed, taxPaise, servicePaise };
  result.status = `${parsed.length} ${parsed.length === 1 ? 'item' : 'items'} split between ${users.length} ${users.length === 1 ? 'person' : 'people'}`;
  return result;
}
