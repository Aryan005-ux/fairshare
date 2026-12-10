import { describe, it, expect } from 'vitest';
import { allocateProportionally, calculateSplits } from '../../src/services/splitCalculator.js';

const sum = (splits) => splits.reduce((total, s) => total + s.amountPaise, 0);
const amountsByUser = (splits) => Object.fromEntries(splits.map((s) => [s.user, s.amountPaise]));

describe('allocateProportionally', () => {
  it('gives leftover paise to the largest remainders', () => {
    // 1000 split 1:1:1 → 333.33 each → one leftover paisa, tie broken by key order
    expect(allocateProportionally(1000, [1, 1, 1], ['a', 'b', 'c'])).toEqual([334, 333, 333]);
  });

  it('prefers the larger fractional part over key order', () => {
    // 100 split 1:2 → 33.33 / 66.67 → the leftover goes to the 66.67 part
    expect(allocateProportionally(100, [1, 2], ['a', 'b'])).toEqual([33, 67]);
  });

  it('always sums to the original amount', () => {
    const weights = [7, 13, 1, 29, 3];
    const result = allocateProportionally(99_999, weights, ['a', 'b', 'c', 'd', 'e']);
    expect(result.reduce((a, b) => a + b, 0)).toBe(99_999);
  });
});

describe('calculateSplits — equal', () => {
  it('splits evenly when the amount divides exactly', () => {
    const splits = calculateSplits(900, 'equal', [{ user: 'a' }, { user: 'b' }, { user: 'c' }]);
    expect(amountsByUser(splits)).toEqual({ a: 300, b: 300, c: 300 });
  });

  it('distributes leftover paise deterministically (₹100 / 3)', () => {
    const splits = calculateSplits(10_000, 'equal', [{ user: 'c' }, { user: 'a' }, { user: 'b' }]);
    expect(amountsByUser(splits)).toEqual({ a: 3334, b: 3333, c: 3333 });
    expect(sum(splits)).toBe(10_000);
  });

  it('gives the same result regardless of participant order', () => {
    const forward = calculateSplits(1001, 'equal', [{ user: 'a' }, { user: 'b' }, { user: 'c' }]);
    const reversed = calculateSplits(1001, 'equal', [{ user: 'c' }, { user: 'b' }, { user: 'a' }]);
    expect(reversed).toEqual(forward);
  });

  it('handles an amount smaller than the number of people', () => {
    const splits = calculateSplits(2, 'equal', [{ user: 'a' }, { user: 'b' }, { user: 'c' }]);
    expect(amountsByUser(splits)).toEqual({ a: 1, b: 1, c: 0 });
  });

  it('stores null as the input value', () => {
    const [split] = calculateSplits(500, 'equal', [{ user: 'a' }]);
    expect(split).toEqual({ user: 'a', amountPaise: 500, value: null });
  });
});

describe('calculateSplits — exact', () => {
  it('accepts amounts that add up to the total', () => {
    const splits = calculateSplits(1000, 'exact', [
      { user: 'a', value: 250 },
      { user: 'b', value: 750 },
    ]);
    expect(amountsByUser(splits)).toEqual({ a: 250, b: 750 });
  });

  it('rejects amounts that do not add up, reporting both totals', () => {
    expect(() =>
      calculateSplits(1000, 'exact', [
        { user: 'a', value: 250 },
        { user: 'b', value: 700 },
      ]),
    ).toThrow(
      expect.objectContaining({ statusCode: 400, details: { expected: 1000, actual: 950 } }),
    );
  });

  it('rejects zero, negative and fractional amounts', () => {
    for (const value of [0, -100, 10.5]) {
      expect(() =>
        calculateSplits(1000, 'exact', [
          { user: 'a', value },
          { user: 'b', value: 1000 - value },
        ]),
      ).toThrow(/positive whole-number amount/);
    }
  });
});

describe('calculateSplits — percentage', () => {
  it('splits by basis points', () => {
    const splits = calculateSplits(20_000, 'percentage', [
      { user: 'a', value: 5000 },
      { user: 'b', value: 3000 },
      { user: 'c', value: 2000 },
    ]);
    expect(amountsByUser(splits)).toEqual({ a: 10_000, b: 6000, c: 4000 });
  });

  it('handles thirds (33.34 / 33.33 / 33.33) without losing paise', () => {
    const splits = calculateSplits(10_000, 'percentage', [
      { user: 'a', value: 3334 },
      { user: 'b', value: 3333 },
      { user: 'c', value: 3333 },
    ]);
    expect(sum(splits)).toBe(10_000);
    expect(amountsByUser(splits)).toEqual({ a: 3334, b: 3333, c: 3333 });
  });

  it('rejects percentages that do not total 100%', () => {
    expect(() =>
      calculateSplits(1000, 'percentage', [
        { user: 'a', value: 5000 },
        { user: 'b', value: 4000 },
      ]),
    ).toThrow(/must add up to 100% \(got 90%\)/);
  });

  it('rejects a percentage above 100%', () => {
    expect(() => calculateSplits(1000, 'percentage', [{ user: 'a', value: 10_001 }])).toThrow(
      /positive whole-number percentage/,
    );
  });
});

describe('calculateSplits — shares', () => {
  it('splits proportionally to share counts (2:1:1)', () => {
    const splits = calculateSplits(900_000, 'shares', [
      { user: 'a', value: 2 },
      { user: 'b', value: 1 },
      { user: 'c', value: 1 },
    ]);
    expect(amountsByUser(splits)).toEqual({ a: 450_000, b: 225_000, c: 225_000 });
  });

  it('rounds with the largest remainder method', () => {
    // 1000 by 1:1:1:4 → 142.86, 142.86, 142.86, 571.43 → 3 leftover paise go to the .86 parts
    const splits = calculateSplits(1000, 'shares', [
      { user: 'a', value: 1 },
      { user: 'b', value: 1 },
      { user: 'c', value: 1 },
      { user: 'd', value: 4 },
    ]);
    expect(amountsByUser(splits)).toEqual({ a: 143, b: 143, c: 143, d: 571 });
  });

  it('rejects zero shares', () => {
    expect(() =>
      calculateSplits(1000, 'shares', [
        { user: 'a', value: 0 },
        { user: 'b', value: 1 },
      ]),
    ).toThrow(/positive whole-number share count/);
  });
});

describe('calculateSplits — input validation', () => {
  it('rejects a non-positive or fractional total', () => {
    for (const amount of [0, -5, 10.5]) {
      expect(() => calculateSplits(amount, 'equal', [{ user: 'a' }])).toThrow(/positive whole/);
    }
  });

  it('rejects an empty participant list', () => {
    expect(() => calculateSplits(1000, 'equal', [])).toThrow(/At least one participant/);
  });

  it('rejects duplicate participants', () => {
    expect(() => calculateSplits(1000, 'equal', [{ user: 'a' }, { user: 'a' }])).toThrow(
      /only once/,
    );
  });

  it('rejects an unknown split type', () => {
    expect(() => calculateSplits(1000, 'random', [{ user: 'a' }])).toThrow(/Unknown split type/);
  });
});
