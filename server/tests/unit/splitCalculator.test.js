import { describe, it, expect } from 'vitest';
import { allocateProportionally, calculateSplits } from '../../src/services/splitCalculator.js';
import { createRandom } from '../helpers/random.js';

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

describe('itemized bills', () => {
  // Pizza shared by a and b, beer for a, salad for c; 5% GST and 10% service on ₹12.00 of food.
  const restaurantBill = {
    items: [
      { name: 'Pizza', amountPaise: 600, sharedBy: ['a', 'b'] },
      { name: 'Beer', amountPaise: 300, sharedBy: ['a'] },
      { name: 'Salad', amountPaise: 300, sharedBy: ['c'] },
    ],
    taxPaise: 60,
    servicePaise: 120,
  };

  it('splits each item among who had it, then tax and service by what each person ordered', () => {
    expect(calculateSplits(1380, 'itemized', undefined, restaurantBill)).toEqual([
      // a ordered half the food (₹6.00 of ₹12.00), so pays half the ₹1.80 tax and service.
      { user: 'a', amountPaise: 690, value: 600 },
      { user: 'b', amountPaise: 345, value: 300 },
      { user: 'c', amountPaise: 345, value: 300 },
    ]);
  });

  it('rounds to the paisa and still adds up exactly', () => {
    const splits = calculateSplits(110, 'itemized', undefined, {
      items: [{ name: 'Nachos', amountPaise: 100, sharedBy: ['c', 'a', 'b'] }],
      taxPaise: 10,
    });
    // ₹1.00 between three is 34 + 33 + 33; the 10 paise tax follows the same weights.
    expect(amountsByUser(splits)).toEqual({ a: 38, b: 36, c: 36 });
    expect(sum(splits)).toBe(110);
  });

  it('handles bills near the ₹1 crore limit without losing precision', () => {
    // amount × weight here is 2.5 × 10¹⁷, past what a JavaScript number holds exactly.
    const splits = calculateSplits(1_000_000_000, 'itemized', undefined, {
      items: [
        { name: 'Venue', amountPaise: 300_000_001, sharedBy: ['a'] },
        { name: 'Catering', amountPaise: 199_999_999, sharedBy: ['b'] },
      ],
      taxPaise: 499_999_999,
      servicePaise: 1,
    });
    expect(sum(splits)).toBe(1_000_000_000);
    expect(amountsByUser(splits)).toEqual({ a: 600_000_002, b: 399_999_998 });
  });

  it('rejects a bill whose lines do not add up to the total, explaining the gap', () => {
    expect(() => calculateSplits(1400, 'itemized', undefined, restaurantBill)).toThrow(
      'Items, tax and service add up to 1380 paise but the expense is 1400 paise',
    );
  });

  it.each([
    [{ items: [] }, 'Add at least one item from the bill'],
    [{ items: [{ name: 'Tea', amountPaise: 50, sharedBy: [] }] }, 'Choose who shared "Tea"'],
    [
      { items: [{ name: 'Tea', amountPaise: 50, sharedBy: ['a', 'a'] }] },
      'Each person can appear only once on "Tea"',
    ],
    [{ items: [{ name: 'Tea', amountPaise: 0, sharedBy: ['a'] }] }, '"Tea" needs a price'],
    [
      { items: [{ name: 'Tea', amountPaise: 50, sharedBy: ['a'] }], taxPaise: -1 },
      'Tax must be zero',
    ],
    // Edge cases suggested by Code0 (docs/CODE0_LOG.md, Activity 2).
    [{ items: [{ name: 'Tea', amountPaise: -50, sharedBy: ['a'] }] }, '"Tea" needs a price'],
    [{ items: [{ name: 'Tea', amountPaise: 10.5, sharedBy: ['a'] }] }, '"Tea" needs a price'],
    [{ items: [{ name: 'Tea', sharedBy: ['a'] }] }, '"Tea" needs a price'],
    [
      { items: [{ name: 'Tea', amountPaise: 50, sharedBy: ['a'] }], taxPaise: 10.5 },
      'Tax must be zero',
    ],
    [
      { items: [{ name: 'Tea', amountPaise: 50, sharedBy: ['a'] }], taxPaise: null },
      'Tax must be zero',
    ],
    [
      { items: [{ name: 'Tea', amountPaise: 50, sharedBy: ['a'] }], servicePaise: -1 },
      'Service charge must be zero',
    ],
    [{ items: [{ name: 'Tea', amountPaise: 50, sharedBy: null }] }, 'Choose who shared "Tea"'],
    [{ items: [{ name: 'Tea', amountPaise: 50 }] }, 'Choose who shared "Tea"'],
    // Code0 expected this message here; the function used to crash with a TypeError instead.
    [{ items: [{ name: 'Tea', amountPaise: 50, sharedBy: 'a' }] }, 'Choose who shared "Tea"'],
  ])('rejects invalid bills (%#)', (bill, message) => {
    expect(() => calculateSplits(50, 'itemized', undefined, bill)).toThrow(message);
  });

  it('rejects a missing bill with a clear message', () => {
    expect(() => calculateSplits(50, 'itemized', undefined, undefined)).toThrow(
      'Add at least one item from the bill',
    );
    expect(() => calculateSplits(50, 'itemized', undefined, null)).toThrow(
      'Add at least one item from the bill',
    );
  });

  it('adds up each person across items, with no tax or service, sorted by user id', () => {
    // ₹1.00 then ₹1.01 between b and a: the odd paisa of the second goes to a (tie-break).
    const splits = calculateSplits(201, 'itemized', undefined, {
      items: [
        { name: 'A', amountPaise: 100, sharedBy: ['b', 'a'] },
        { name: 'B', amountPaise: 101, sharedBy: ['b', 'a'] },
      ],
      taxPaise: 0,
      servicePaise: 0,
    });
    expect(splits).toEqual([
      { user: 'a', amountPaise: 101, value: 101 },
      { user: 'b', amountPaise: 100, value: 100 },
    ]);
  });

  it('treats ids as strings and ignores the participants list', () => {
    const bill = { items: [{ name: 'X', amountPaise: 100, sharedBy: [1, 2] }] };
    const expected = [
      { user: '1', amountPaise: 50, value: 50 },
      { user: '2', amountPaise: 50, value: 50 },
    ];
    expect(calculateSplits(100, 'itemized', undefined, bill)).toEqual(expected);
    expect(calculateSplits(100, 'itemized', [{ user: 'z' }], bill)).toEqual(expected);
  });

  it('always adds up, and spreads tax within a paisa of each exact share, on random bills', () => {
    const random = createRandom(4242);
    for (let i = 0; i < 300; i += 1) {
      const people = Array.from({ length: random.int(1, 8) }, () => random.objectId());
      const items = Array.from({ length: random.int(1, 12) }, (_, n) => {
        const sharedBy = people.filter(() => random.int(0, 1) === 1);
        return {
          name: `Item ${n}`,
          amountPaise: random.int(1, 500_000),
          sharedBy: sharedBy.length ? sharedBy : [people[0]],
        };
      });
      const taxPaise = random.int(0, 50_000);
      const servicePaise = random.int(0, 50_000);
      const itemsPaise = items.reduce((total, item) => total + item.amountPaise, 0);
      const total = itemsPaise + taxPaise + servicePaise;

      const splits = calculateSplits(total, 'itemized', undefined, {
        items,
        taxPaise,
        servicePaise,
      });
      expect(sum(splits)).toBe(total);
      expect(splits.reduce((s, split) => s + split.value, 0)).toBe(itemsPaise);
      for (const split of splits) {
        const exactExtra = ((taxPaise + servicePaise) * split.value) / itemsPaise;
        expect(Math.abs(split.amountPaise - split.value - exactExtra)).toBeLessThan(1);
      }
    }
  });
});
