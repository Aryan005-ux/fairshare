/**
 * Debt simplification: given everyone's net balance, find a short list of payments
 * that settles the whole group.
 *
 * Net balance > 0 → the group owes this person (creditor).
 * Net balance < 0 → this person owes the group (debtor).
 *
 * Greedy strategy: sort creditors and debtors by size, then repeatedly let the biggest
 * remaining debtor pay the biggest remaining creditor as much as possible.
 * Every payment brings at least one person to exactly zero, so with n people who are
 * not already settled there are at most n − 1 payments.
 *
 * Finding the true minimum number of payments is NP-hard (it contains the subset-sum
 * problem: any group of people whose balances sum to zero can settle among themselves).
 * The greedy result is optimal in most real cases and never exceeds n − 1.
 *
 * Runs in O(n log n) for the sort plus O(n) for the matching.
 */

/**
 * @param {{ user: string, netPaise: number }[]} balances  must sum to zero
 * @returns {{ from: string, to: string, amountPaise: number }[]}
 */
export function simplifyDebts(balances) {
  const total = balances.reduce((sum, b) => sum + b.netPaise, 0);
  if (total !== 0) {
    // Balances come from our own ledger, so this would be a bug, not bad user input.
    throw new Error(`Balances must sum to zero, got ${total}`);
  }

  // Largest amount first; ties broken by user id so results are deterministic.
  const bySizeThenId = (a, b) => b.amount - a.amount || a.user.localeCompare(b.user);

  const creditors = balances
    .filter((b) => b.netPaise > 0)
    .map((b) => ({ user: String(b.user), amount: b.netPaise }))
    .sort(bySizeThenId);

  const debtors = balances
    .filter((b) => b.netPaise < 0)
    .map((b) => ({ user: String(b.user), amount: -b.netPaise }))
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
