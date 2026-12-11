import { describe, expect, it } from 'vitest';
// The server's real implementation, imported across the monorepo on purpose: this test exists
// to prove the live preview in the expense form shows exactly what the server will save.
import {
  calculateItemizedSplits,
  calculateSplits,
} from '../../../server/src/services/splitCalculator.js';
import { computeItemizedSplit, computeSplit } from './splits.js';
import { basisPointsToPercentInput, paiseToRupeesInput } from './money.js';

/** Seeded PRNG (mulberry32) so every run checks the same cases. */
function createRandom(seed) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
  const int = (min, max) => min + Math.floor(next() * (max - min + 1));
  const partition = (total, count) => {
    const cuts = new Set();
    while (cuts.size < count - 1) cuts.add(int(1, total - 1));
    const sorted = [0, ...[...cuts].sort((a, b) => a - b), total];
    return sorted.slice(1).map((cut, i) => cut - sorted[i]);
  };
  const objectId = () => Array.from({ length: 24 }, () => int(0, 15).toString(16)).join('');
  return { int, partition, objectId, pick: (items) => items[int(0, items.length - 1)] };
}

/** What a user would type into each row for a given API value. */
const typed = {
  equal: () => '',
  exact: (paise) => paiseToRupeesInput(paise),
  percentage: (basisPoints) => basisPointsToPercentInput(basisPoints),
  shares: (shares) => String(shares),
};

describe.each([11, 22, 33])('expense form preview matches the server (seed %i)', (seed) => {
  it('produces identical per-person amounts and an identical API payload', () => {
    const random = createRandom(seed);
    for (let i = 0; i < 300; i += 1) {
      const people = Array.from({ length: random.int(1, 15) }, () => random.objectId());
      const splitType = random.pick(['equal', 'exact', 'percentage', 'shares']);
      const amountPaise =
        splitType === 'exact' ? random.int(people.length, 5_000_000) : random.int(1, 1_000_000_000);
      const values = {
        equal: () => people.map(() => undefined),
        exact: () => random.partition(amountPaise, people.length),
        percentage: () => random.partition(10_000, people.length),
        shares: () => people.map(() => random.int(1, 1000)),
      }[splitType]();

      const preview = computeSplit({
        amountPaise,
        splitType,
        rows: people.map((userId, index) => ({
          userId,
          included: true,
          value: typed[splitType](values[index]),
        })),
      });
      expect(preview.error).toBeNull();

      const saved = calculateSplits(amountPaise, splitType, preview.participants);
      for (const split of saved) {
        expect(preview.amounts[split.user]).toBe(split.amountPaise);
      }
    }
  });
});

describe.each([44, 55])('itemised bill preview matches the server (seed %i)', (seed) => {
  it('gives every person the same share and sends what the server expects', () => {
    const random = createRandom(seed);
    for (let i = 0; i < 300; i += 1) {
      const people = Array.from({ length: random.int(1, 10) }, () => random.objectId());
      const items = Array.from({ length: random.int(1, 15) }, (_, n) => {
        const sharedBy = people.filter(() => random.int(0, 1) === 1);
        return {
          name: `Item ${n + 1}`,
          amount: paiseToRupeesInput(random.int(1, 2_000_000)),
          sharedBy: sharedBy.length ? sharedBy : [random.pick(people)],
        };
      });
      const tax = random.int(0, 3) === 0 ? '' : paiseToRupeesInput(random.int(0, 200_000));
      const service = paiseToRupeesInput(random.int(0, 200_000));

      const preview = computeItemizedSplit({ items, tax, service });
      expect(preview.error).toBeNull();

      const saved = calculateItemizedSplits(preview.totalPaise, preview.payload);
      expect(saved.length).toBe(Object.keys(preview.amounts).length);
      for (const split of saved) {
        expect(preview.amounts[split.user]).toBe(split.amountPaise);
        expect(preview.subtotals[split.user]).toBe(split.value);
      }
    }
  });
});
