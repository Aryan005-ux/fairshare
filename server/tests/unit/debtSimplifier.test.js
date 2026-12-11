import { describe, it, expect } from 'vitest';
import { EXACT_LIMIT, planSettlement, simplifyDebts } from '../../src/services/debtSimplifier.js';
import { createRandom } from '../helpers/random.js';

/** Applies the payments to the balances; every balance must end at exactly zero. */
function applyPayments(balances, payments) {
  const net = Object.fromEntries(balances.map((b) => [b.user, b.netPaise]));
  for (const { from, to, amountPaise } of payments) {
    net[from] += amountPaise;
    net[to] -= amountPaise;
  }
  return net;
}

describe('simplifyDebts', () => {
  it('returns no payments when everyone is settled', () => {
    expect(
      simplifyDebts([
        { user: 'a', netPaise: 0 },
        { user: 'b', netPaise: 0 },
      ]),
    ).toEqual([]);
  });

  it('creates a single payment between two people', () => {
    expect(
      simplifyDebts([
        { user: 'a', netPaise: 500 },
        { user: 'b', netPaise: -500 },
      ]),
    ).toEqual([{ from: 'b', to: 'a', amountPaise: 500 }]);
  });

  it('collapses a debt chain A→B→C into one payment', () => {
    // b owes a 100 and c owes b 100: b is net zero, so c can pay a directly
    const balances = [
      { user: 'a', netPaise: 100 },
      { user: 'b', netPaise: 0 },
      { user: 'c', netPaise: -100 },
    ];
    expect(simplifyDebts(balances)).toEqual([{ from: 'c', to: 'a', amountPaise: 100 }]);
  });

  it('matches the largest debtor with the largest creditor first', () => {
    const balances = [
      { user: 'a', netPaise: 700 },
      { user: 'b', netPaise: 300 },
      { user: 'c', netPaise: -800 },
      { user: 'd', netPaise: -200 },
    ];
    expect(simplifyDebts(balances)).toEqual([
      { from: 'c', to: 'a', amountPaise: 700 },
      { from: 'c', to: 'b', amountPaise: 100 },
      { from: 'd', to: 'b', amountPaise: 200 },
    ]);
  });

  it('settles every balance to zero using at most n − 1 payments', () => {
    const balances = [
      { user: 'a', netPaise: 12_345 },
      { user: 'b', netPaise: -4_000 },
      { user: 'c', netPaise: 7_655 },
      { user: 'd', netPaise: -10_000 },
      { user: 'e', netPaise: -6_000 },
      { user: 'f', netPaise: 0 },
    ];
    const payments = simplifyDebts(balances);
    const unsettled = balances.filter((b) => b.netPaise !== 0).length;

    expect(payments.length).toBeLessThanOrEqual(unsettled - 1);
    expect(Object.values(applyPayments(balances, payments)).every((v) => v === 0)).toBe(true);
    expect(payments.every((p) => p.amountPaise > 0 && p.from !== p.to)).toBe(true);
  });

  it('is deterministic when balances tie', () => {
    const balances = [
      { user: 'b', netPaise: 100 },
      { user: 'a', netPaise: 100 },
      { user: 'c', netPaise: -200 },
    ];
    expect(simplifyDebts(balances)).toEqual([
      { from: 'c', to: 'a', amountPaise: 100 },
      { from: 'c', to: 'b', amountPaise: 100 },
    ]);
  });

  it('throws if balances do not sum to zero (ledger bug guard)', () => {
    expect(() =>
      simplifyDebts([
        { user: 'a', netPaise: 100 },
        { user: 'b', netPaise: -99 },
      ]),
    ).toThrow(/sum to zero/);
  });
});

/**
 * An independent, slow but obviously-correct answer: try every way of letting the first
 * unsettled person settle with someone of the opposite sign, and keep the shortest.
 */
function bruteForceMinimum(amounts) {
  const net = amounts.filter((a) => a !== 0);
  function search(start) {
    while (start < net.length && net[start] === 0) start += 1;
    if (start === net.length) return 0;
    let best = Infinity;
    for (let j = start + 1; j < net.length; j += 1) {
      if (net[j] * net[start] < 0) {
        net[j] += net[start];
        best = Math.min(best, 1 + search(start + 1));
        net[j] -= net[start];
      }
    }
    return best;
  }
  return search(0);
}

const toBalances = (amounts) =>
  amounts.map((netPaise, i) => ({ user: `u${String(i).padStart(2, '0')}`, netPaise }));

describe('planSettlement: provably fewest payments', () => {
  it('beats the greedy method on the classic counter-example', () => {
    // Greedy: 5 payments. Best: {+500 −400 −100} and {+500 −300 −200}, 2 + 2 = 4.
    const balances = toBalances([500, 500, -400, -300, -200, -100]);
    const plan = planSettlement(balances);

    expect(plan.payments).toHaveLength(4);
    expect(plan.provablyMinimal).toBe(true);
    expect(plan.clusters).toHaveLength(2);
    expect(Object.values(applyPayments(balances, plan.payments)).every((v) => v === 0)).toBe(true);
  });

  it('settles independent pairs separately instead of routing money through others', () => {
    const balances = toBalances([300, -300, 700, -700]);
    expect(planSettlement(balances)).toEqual({
      payments: [
        { from: 'u01', to: 'u00', amountPaise: 300 },
        { from: 'u03', to: 'u02', amountPaise: 700 },
      ],
      provablyMinimal: true,
      clusters: [
        ['u00', 'u01'],
        ['u02', 'u03'],
      ],
    });
  });

  it('matches a brute-force search on hundreds of random small groups', () => {
    const random = createRandom(2026);
    for (let i = 0; i < 400; i += 1) {
      // Round amounts from a small set, so zero-sum subgroups are common.
      const amounts = Array.from({ length: random.int(1, 8) }, () => random.int(-5, 5) * 100);
      amounts.push(-amounts.reduce((sum, a) => sum + a, 0));
      const balances = toBalances(amounts);

      const { payments } = planSettlement(balances);
      expect(payments).toHaveLength(bruteForceMinimum(amounts));
      expect(Object.values(applyPayments(balances, payments)).every((v) => v === 0)).toBe(true);
    }
  });

  it(`solves ${EXACT_LIMIT} people exactly and quickly, and falls back to greedy above that`, () => {
    const random = createRandom(7);
    const amounts = Array.from({ length: EXACT_LIMIT - 1 }, () => random.int(-9, 9) * 1000 + 1);
    amounts.push(-amounts.reduce((sum, a) => sum + a, 0));

    const started = performance.now();
    const exact = planSettlement(toBalances(amounts));
    expect(performance.now() - started).toBeLessThan(1000);
    expect(exact.provablyMinimal).toBe(true);

    const big = planSettlement(toBalances([...amounts.slice(0, -1), 5, -5 + amounts.at(-1)]));
    expect(big.provablyMinimal).toBe(false);
    expect(big.payments.length).toBeLessThanOrEqual(EXACT_LIMIT);
  });
});
