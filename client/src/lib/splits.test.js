import { describe, it, expect } from 'vitest';
import { computeSplit } from './splits.js';

const rows = (entries) =>
  entries.map(([userId, value = '', included = true]) => ({ userId, value, included }));

describe('computeSplit — equal', () => {
  it('previews the same amounts the server will store (₹100 / 3)', () => {
    const result = computeSplit({
      amountPaise: 10_000,
      splitType: 'equal',
      rows: rows([['c'], ['a'], ['b']]),
    });
    expect(result.error).toBeNull();
    expect(result.amounts).toEqual({ a: 3334, b: 3333, c: 3333 });
    expect(result.participants).toEqual([{ user: 'a' }, { user: 'b' }, { user: 'c' }]);
  });

  it('ignores people who are not included', () => {
    const result = computeSplit({
      amountPaise: 1000,
      splitType: 'equal',
      rows: rows([['a'], ['b', '', false]]),
    });
    expect(result.amounts).toEqual({ a: 1000 });
  });

  it('requires at least one person and a total', () => {
    expect(computeSplit({ amountPaise: 1000, splitType: 'equal', rows: [] }).error).toMatch(
      /at least one person/,
    );
    expect(
      computeSplit({ amountPaise: null, splitType: 'equal', rows: rows([['a']]) }).error,
    ).toMatch(/total amount/);
  });
});

describe('computeSplit — exact', () => {
  it('reports how much is left to assign', () => {
    const result = computeSplit({
      amountPaise: 10_000,
      splitType: 'exact',
      rows: rows([
        ['a', '30'],
        ['b', '50'],
      ]),
    });
    expect(result.error).toBe('₹20.00 left to assign');
    expect(result.amounts).toEqual({ a: 3000, b: 5000 });
  });

  it('reports when the amounts exceed the total', () => {
    const result = computeSplit({
      amountPaise: 10_000,
      splitType: 'exact',
      rows: rows([
        ['a', '60'],
        ['b', '50.50'],
      ]),
    });
    expect(result.error).toBe('₹10.50 more than the total');
  });

  it('is valid when the amounts match and sends paise values', () => {
    const result = computeSplit({
      amountPaise: 10_000,
      splitType: 'exact',
      rows: rows([
        ['a', '25.25'],
        ['b', '74.75'],
      ]),
    });
    expect(result.error).toBeNull();
    expect(result.participants).toEqual([
      { user: 'a', value: 2525 },
      { user: 'b', value: 7475 },
    ]);
  });

  it('asks for a value in every selected row', () => {
    const result = computeSplit({
      amountPaise: 10_000,
      splitType: 'exact',
      rows: rows([
        ['a', '100'],
        ['b', ''],
      ]),
    });
    expect(result.error).toMatch(/an amount for everyone/);
  });
});

describe('computeSplit — percentage', () => {
  it('converts to basis points and previews amounts', () => {
    const result = computeSplit({
      amountPaise: 20_000,
      splitType: 'percentage',
      rows: rows([
        ['a', '50'],
        ['b', '30'],
        ['c', '20'],
      ]),
    });
    expect(result.error).toBeNull();
    expect(result.participants.map((p) => p.value)).toEqual([5000, 3000, 2000]);
    expect(result.amounts).toEqual({ a: 10_000, b: 6000, c: 4000 });
  });

  it('explains when percentages do not total 100%', () => {
    const result = computeSplit({
      amountPaise: 1000,
      splitType: 'percentage',
      rows: rows([
        ['a', '33.33'],
        ['b', '33.33'],
      ]),
    });
    expect(result.error).toBe('Percentages add up to 66.66% (need 100%)');
  });
});

describe('computeSplit — shares', () => {
  it('splits proportionally to shares (2:1:1)', () => {
    const result = computeSplit({
      amountPaise: 900_000,
      splitType: 'shares',
      rows: rows([
        ['a', '2'],
        ['b', '1'],
        ['c', '1'],
      ]),
    });
    expect(result.amounts).toEqual({ a: 450_000, b: 225_000, c: 225_000 });
    expect(result.status).toBe('4 shares in total');
  });

  it('rejects fractional or zero shares', () => {
    for (const value of ['1.5', '0']) {
      const result = computeSplit({
        amountPaise: 1000,
        splitType: 'shares',
        rows: rows([
          ['a', value],
          ['b', '1'],
        ]),
      });
      expect(result.error).toMatch(/whole number of shares/);
    }
  });
});
