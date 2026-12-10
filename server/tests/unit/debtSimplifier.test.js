import { describe, it, expect } from 'vitest';
import { simplifyDebts } from '../../src/services/debtSimplifier.js';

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
