import { describe, it, expect } from 'vitest';
import { computeNetBalances, pairwiseDebts } from '../../src/services/ledger.js';

const asMap = (balances) => Object.fromEntries(balances.map((b) => [b.user, b.netPaise]));

describe('computeNetBalances', () => {
  it('credits the payer and debits each participant', () => {
    // a paid for b (300) and c (300)
    const debts = [
      { debtor: 'b', creditor: 'a', amountPaise: 300 },
      { debtor: 'c', creditor: 'a', amountPaise: 300 },
    ];
    expect(asMap(computeNetBalances(debts, []))).toEqual({ a: 600, b: -300, c: -300 });
  });

  it('applies settlements in the right direction', () => {
    const debts = [{ debtor: 'b', creditor: 'a', amountPaise: 300 }];
    const settlements = [{ from: 'b', to: 'a', amountPaise: 300 }];
    expect(asMap(computeNetBalances(debts, settlements))).toEqual({ a: 0, b: 0 });
  });

  it('includes members with no activity as zero', () => {
    expect(asMap(computeNetBalances([], [], ['a', 'b']))).toEqual({ a: 0, b: 0 });
  });

  it('always sums to zero', () => {
    const debts = [
      { debtor: 'b', creditor: 'a', amountPaise: 1234 },
      { debtor: 'a', creditor: 'c', amountPaise: 999 },
      { debtor: 'c', creditor: 'b', amountPaise: 17 },
    ];
    const settlements = [{ from: 'c', to: 'a', amountPaise: 50 }];
    const total = computeNetBalances(debts, settlements).reduce((s, b) => s + b.netPaise, 0);
    expect(total).toBe(0);
  });
});

describe('pairwiseDebts', () => {
  it('lists one debt per pair with an outstanding balance, pointing from debtor to creditor', () => {
    const debts = [
      { debtor: 'b', creditor: 'a', amountPaise: 100 },
      { debtor: 'c', creditor: 'b', amountPaise: 100 },
    ];
    expect(pairwiseDebts(debts, [])).toEqual([
      { from: 'b', to: 'a', amountPaise: 100 },
      { from: 'c', to: 'b', amountPaise: 100 },
    ]);
  });

  it('keeps what is left of a partly repaid debt, in the right direction', () => {
    const debts = [
      { debtor: 'b', creditor: 'a', amountPaise: 100 },
      { debtor: 'a', creditor: 'b', amountPaise: 30 },
    ];
    const settlements = [{ from: 'b', to: 'a', amountPaise: 20 }];
    expect(pairwiseDebts(debts, settlements)).toEqual([{ from: 'b', to: 'a', amountPaise: 50 }]);
  });

  it('nets debts in opposite directions within a pair', () => {
    const debts = [
      { debtor: 'b', creditor: 'a', amountPaise: 100 },
      { debtor: 'a', creditor: 'b', amountPaise: 100 },
    ];
    expect(pairwiseDebts(debts, [])).toEqual([]);
  });

  it('removes a pair once it is settled', () => {
    const debts = [{ debtor: 'b', creditor: 'a', amountPaise: 100 }];
    const settlements = [{ from: 'b', to: 'a', amountPaise: 100 }];
    expect(pairwiseDebts(debts, settlements)).toEqual([]);
  });
});
