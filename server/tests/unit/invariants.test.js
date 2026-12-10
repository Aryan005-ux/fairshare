import { describe, it, expect } from 'vitest';
import { calculateSplits } from '../../src/services/splitCalculator.js';
import { simplifyDebts } from '../../src/services/debtSimplifier.js';
import { computeNetBalances } from '../../src/services/ledger.js';
import { MAX_AMOUNT_PAISE, TOTAL_BASIS_POINTS } from '../../src/config/constants.js';
import { createRandom } from '../helpers/random.js';

/**
 * Invariant tests: instead of hand-picked examples, generate hundreds of random (but
 * seeded, so reproducible) cases and check the rules that must ALWAYS hold for money.
 */

const SEEDS = [1, 2, 3, 4, 5];
const CASES_PER_SEED = 200;

/** A random but valid expense split among `people` (default: 1–20 new people). */
function randomExpense(random, people = randomPeople(random)) {
  const splitType = random.pick(['equal', 'exact', 'percentage', 'shares']);
  const withValues = (values) => people.map((user, i) => ({ user, value: values[i] }));

  if (splitType === 'exact') {
    const amountPaise = random.int(people.length, 10_000_000);
    return {
      amountPaise,
      splitType,
      participants: withValues(random.partition(amountPaise, people.length)),
    };
  }
  const amountPaise = random.int(1, MAX_AMOUNT_PAISE);
  if (splitType === 'percentage') {
    return {
      amountPaise,
      splitType,
      participants: withValues(random.partition(TOTAL_BASIS_POINTS, people.length)),
    };
  }
  if (splitType === 'shares') {
    return {
      amountPaise,
      splitType,
      participants: withValues(people.map(() => random.int(1, 1000))),
    };
  }
  return { amountPaise, splitType, participants: people.map((user) => ({ user })) };
}

function randomPeople(random) {
  return Array.from({ length: random.int(1, 20) }, () => random.objectId());
}

describe.each(SEEDS)('calculateSplits invariants (seed %i)', (seed) => {
  const random = createRandom(seed);
  const cases = Array.from({ length: CASES_PER_SEED }, () => randomExpense(random));

  it('never creates or loses a paisa: splits always sum to the total', () => {
    for (const { amountPaise, splitType, participants } of cases) {
      const splits = calculateSplits(amountPaise, splitType, participants);
      expect(splits.reduce((sum, s) => sum + s.amountPaise, 0)).toBe(amountPaise);
      for (const s of splits) {
        expect(Number.isInteger(s.amountPaise) && s.amountPaise >= 0).toBe(true);
      }
    }
  });

  it('gives everyone their fair share to within one paisa', () => {
    for (const { amountPaise, splitType, participants } of cases) {
      const splits = calculateSplits(amountPaise, splitType, participants);
      const weightOf = (p) => (splitType === 'equal' ? 1 : p.value);
      const totalWeight = participants.reduce((sum, p) => sum + weightOf(p), 0);
      for (const p of participants) {
        const exactShare = (amountPaise * weightOf(p)) / totalWeight;
        const split = splits.find((s) => s.user === p.user);
        expect(Math.abs(split.amountPaise - exactShare)).toBeLessThan(1);
      }
    }
  });

  it('gives the same result whatever order the participants are listed in', () => {
    for (const { amountPaise, splitType, participants } of cases.slice(0, 50)) {
      expect(calculateSplits(amountPaise, splitType, random.shuffle(participants))).toEqual(
        calculateSplits(amountPaise, splitType, participants),
      );
    }
  });
});

/** Random net balances for `count` people that sum to zero, as the ledger guarantees. */
function randomBalances(random, count) {
  const balances = Array.from({ length: count - 1 }, () => ({
    user: random.objectId(),
    netPaise: random.int(-10_000_000, 10_000_000),
  }));
  const rest = balances.reduce((sum, b) => sum + b.netPaise, 0);
  return [...balances, { user: random.objectId(), netPaise: -rest }];
}

describe.each(SEEDS)('simplifyDebts invariants (seed %i)', (seed) => {
  const random = createRandom(seed * 7919);

  it('settles everyone to exactly zero in at most n − 1 sensible payments', () => {
    for (let i = 0; i < CASES_PER_SEED; i += 1) {
      const balances = randomBalances(random, random.int(2, 30));
      const payments = simplifyDebts(balances);

      const net = new Map(balances.map((b) => [b.user, b.netPaise]));
      for (const { from, to, amountPaise } of payments) {
        expect(Number.isInteger(amountPaise) && amountPaise > 0).toBe(true);
        expect(from).not.toBe(to);
        // Only people who owe pay, and only people who are owed receive.
        expect(net.get(from)).toBeLessThan(0);
        expect(net.get(to)).toBeGreaterThan(0);
        net.set(from, net.get(from) + amountPaise);
        net.set(to, net.get(to) - amountPaise);
      }
      expect([...net.values()].every((v) => v === 0)).toBe(true);

      const unsettled = balances.filter((b) => b.netPaise !== 0).length;
      expect(payments.length).toBeLessThanOrEqual(Math.max(unsettled - 1, 0));
    }
  });
});

describe.each(SEEDS)('ledger round trip (seed %i)', (seed) => {
  const random = createRandom(seed * 104_729);

  it('balances from any expenses sum to zero, and the suggested payments clear them', () => {
    for (let i = 0; i < 50; i += 1) {
      const members = Array.from({ length: random.int(2, 12) }, () => random.objectId());
      const expenseDebts = [];
      for (let e = 0; e < random.int(1, 15); e += 1) {
        // Any non-empty subset of the group shares the expense; any member may have paid.
        const sharers = random.shuffle(members).slice(0, random.int(1, members.length));
        const { amountPaise, splitType, participants } = randomExpense(random, sharers);
        const paidBy = random.pick(members);
        for (const split of calculateSplits(amountPaise, splitType, participants)) {
          if (split.user !== paidBy) {
            expenseDebts.push({
              debtor: split.user,
              creditor: paidBy,
              amountPaise: split.amountPaise,
            });
          }
        }
      }

      const balances = computeNetBalances(expenseDebts, [], members);
      expect(balances.reduce((sum, b) => sum + b.netPaise, 0)).toBe(0);

      const after = computeNetBalances(expenseDebts, simplifyDebts(balances), members);
      expect(after.every((b) => b.netPaise === 0)).toBe(true);
    }
  });
});
