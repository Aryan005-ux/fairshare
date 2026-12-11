/**
 * Debt simplification: given everyone's net balance, find the shortest list of payments
 * that settles the whole group.
 *
 * Net balance > 0 → the group owes this person (creditor).
 * Net balance < 0 → this person owes the group (debtor).
 *
 * WHY THE MINIMUM IS "n − k"
 * Picture the payments as edges between the n people who aren't settled. Each connected
 * cluster of people must have balances summing to zero (money only moves inside it), and a
 * cluster of size s needs at least s − 1 edges to be connected. So if the people can be split
 * into at most k zero-sum clusters, no plan beats n − k payments. Conversely, settling each
 * cluster on its own with the greedy method below takes at most s − 1 payments, so n − k is
 * exactly achievable. The problem is therefore: split the people into as many zero-sum
 * clusters as possible.
 *
 * EXACT METHOD (n ≤ EXACT_LIMIT)
 * That split is NP-hard in general (it contains subset-sum), but groups are small. A dynamic
 * programme over subsets ("bitmasks") solves it exactly:
 *   best[mask] = the most zero-sum clusters the people in `mask` can be split into,
 *                for masks whose balances sum to zero
 *   best[mask] = max over people i in mask of best[mask without i], plus 1 if sum(mask) = 0
 * Removing people one at a time in some order, every point where the remaining set sums to
 * zero closes a cluster, so best[all] is the maximum k. O(2ⁿ · n) time: about a million
 * steps for 16 people, a few milliseconds.
 *
 * GREEDY METHOD (inside each cluster, and for bigger groups)
 * Sort creditors and debtors by size, then let the biggest remaining debtor pay the biggest
 * remaining creditor as much as possible. Every payment brings at least one person to zero,
 * so a cluster of s people takes at most s − 1 payments. Used alone it is usually optimal,
 * but not always: balances +500 +500 −400 −300 −200 −100 take 5 greedy payments, while the
 * split {+500 −400 −100} {+500 −300 −200} needs only 4.
 */

/** Groups with at most this many unsettled people get the provably minimal plan. */
export const EXACT_LIMIT = 16;

// Largest amount first; ties broken by user id so results are deterministic.
const bySizeThenId = (a, b) => b.amount - a.amount || a.user.localeCompare(b.user);

/** Greedy matching for people whose balances sum to zero; at most n − 1 payments. */
function greedySettle(people) {
  const creditors = people
    .filter((p) => p.netPaise > 0)
    .map((p) => ({ user: p.user, amount: p.netPaise }))
    .sort(bySizeThenId);
  const debtors = people
    .filter((p) => p.netPaise < 0)
    .map((p) => ({ user: p.user, amount: -p.netPaise }))
    .sort(bySizeThenId);

  const payments = [];
  let c = 0;
  let d = 0;
  while (c < creditors.length && d < debtors.length) {
    const creditor = creditors[c];
    const debtor = debtors[d];
    const amount = Math.min(creditor.amount, debtor.amount);

    payments.push({ from: debtor.user, to: creditor.user, amountPaise: amount });

    creditor.amount -= amount;
    debtor.amount -= amount;
    if (creditor.amount === 0) c += 1;
    if (debtor.amount === 0) d += 1;
  }
  return payments;
}

/**
 * Splits people (all with non-zero balances summing to zero) into the largest possible
 * number of zero-sum clusters. See the comment at the top of the file.
 */
function maxZeroSumClusters(people) {
  const n = people.length;
  const full = (1 << n) - 1;

  // sum[mask] = total balance of the people in mask, built from the mask minus its lowest bit.
  const sum = new Float64Array(1 << n);
  for (let mask = 1; mask <= full; mask += 1) {
    const low = mask & -mask;
    sum[mask] = sum[mask ^ low] + people[31 - Math.clz32(low)].netPaise;
  }

  const best = new Int8Array(1 << n);
  for (let mask = 1; mask <= full; mask += 1) {
    let most = 0;
    for (let rest = mask; rest; rest &= rest - 1) {
      const without = mask ^ (rest & -rest);
      if (best[without] > most) most = best[without];
    }
    best[mask] = most + (sum[mask] === 0 ? 1 : 0);
  }

  // Walk back from everyone, removing one person at a time along an optimal path. Each time
  // the remaining set sums to zero, the people removed since the last such point form a cluster.
  const clusters = [];
  let current = [];
  let mask = full;
  while (mask) {
    const target = best[mask] - (sum[mask] === 0 ? 1 : 0);
    let i = 0;
    while (!(mask & (1 << i)) || best[mask ^ (1 << i)] !== target) i += 1;
    mask ^= 1 << i;
    current.push(people[i]);
    if (sum[mask] === 0) {
      clusters.push(current);
      current = [];
    }
  }
  return clusters;
}

/**
 * @param {{ user: string, netPaise: number }[]} balances  must sum to zero
 * @returns {{
 *   payments: { from: string, to: string, amountPaise: number }[],
 *   provablyMinimal: boolean,  // true when the exact method ran
 *   clusters: string[][],      // people who settle only among themselves
 * }}
 */
export function planSettlement(balances) {
  const total = balances.reduce((sum, b) => sum + b.netPaise, 0);
  if (total !== 0) {
    // Balances come from our own ledger, so this would be a bug, not bad user input.
    throw new Error(`Balances must sum to zero, got ${total}`);
  }

  const people = balances
    .filter((b) => b.netPaise !== 0)
    .map((b) => ({ user: String(b.user), netPaise: b.netPaise }))
    .sort((a, b) => a.user.localeCompare(b.user));

  if (people.length > EXACT_LIMIT) {
    return {
      payments: greedySettle(people),
      provablyMinimal: false,
      clusters: [people.map((p) => p.user)],
    };
  }

  const clusters = people.length ? maxZeroSumClusters(people) : [];
  return {
    payments: clusters.flatMap(greedySettle),
    provablyMinimal: true,
    clusters: clusters.map((cluster) => cluster.map((p) => p.user).sort()),
  };
}

/** Just the payments, for callers that don't need the proof details. */
export const simplifyDebts = (balances) => planSettlement(balances).payments;
