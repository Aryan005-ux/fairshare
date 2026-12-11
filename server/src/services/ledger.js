/**
 * Pure ledger maths. Works on pairwise debt entries such as
 * "A owes B 500 paise" (from expenses) or "A paid B 500 paise" (from settlements),
 * which balanceService gets from MongoDB aggregations.
 */

/**
 * Net balance per user. Positive = others owe this user; negative = this user owes others.
 *
 * @param {{ debtor: string, creditor: string, amountPaise: number }[]} expenseDebts
 *        one entry per (debtor, creditor) pair: debtor's share of expenses the creditor paid for
 * @param {{ from: string, to: string, amountPaise: number }[]} settlements
 *        money actually paid back
 * @param {string[]} memberIds  users to include even when their balance is zero
 */
export function computeNetBalances(expenseDebts, settlements, memberIds = []) {
  const net = new Map(memberIds.map((id) => [String(id), 0]));
  const add = (user, amount) => net.set(String(user), (net.get(String(user)) ?? 0) + amount);

  for (const { debtor, creditor, amountPaise } of expenseDebts) {
    add(debtor, -amountPaise);
    add(creditor, amountPaise);
  }
  // Paying someone back reduces what you owe (your balance rises) and what they are owed.
  for (const { from, to, amountPaise } of settlements) {
    add(from, amountPaise);
    add(to, -amountPaise);
  }

  return [...net.entries()].map(([user, netPaise]) => ({ user, netPaise }));
}

/**
 * Who owes whom WITHOUT simplification: one debt per pair of people with an outstanding
 * balance between them, netted in both directions. Drawn as the "before" picture of the
 * Settle map, and counted next to the simplified number of payments.
 *
 * @returns {{ from: string, to: string, amountPaise: number }[]}  from owes to
 */
export function pairwiseDebts(expenseDebts, settlements) {
  const pairBalance = new Map(); // key "a|b" with a < b; positive = a owes b

  const record = (owes, owed, amount) => {
    const [a, b] = [String(owes), String(owed)].sort();
    const key = `${a}|${b}`;
    const signed = a === String(owes) ? amount : -amount;
    pairBalance.set(key, (pairBalance.get(key) ?? 0) + signed);
  };

  for (const { debtor, creditor, amountPaise } of expenseDebts)
    record(debtor, creditor, amountPaise);
  // A settlement from → to cancels debt in the from → to direction.
  for (const { from, to, amountPaise } of settlements) record(to, from, amountPaise);

  return [...pairBalance.entries()]
    .filter(([, balance]) => balance !== 0)
    .map(([key, balance]) => {
      const [a, b] = key.split('|');
      return balance > 0
        ? { from: a, to: b, amountPaise: balance }
        : { from: b, to: a, amountPaise: -balance };
    });
}
