import { describe, it, expect, beforeAll, afterEach, afterAll, beforeEach } from 'vitest';
import { useTestDB } from '../helpers/db.js';
import { signUp, createGroupWithMembers } from '../helpers/factories.js';

useTestDB({ beforeAll, afterEach, afterAll });

let group;
let owner;
let alice;
let bob;
let expensesUrl;

beforeEach(async () => {
  ({
    group,
    owner,
    members: [alice, bob],
  } = await createGroupWithMembers(2));
  expensesUrl = `/api/groups/${group._id}/expenses`;
});

const equalExpense = (overrides = {}) => ({
  description: 'Groceries',
  amountPaise: 30_000,
  paidBy: owner.user._id,
  splitType: 'equal',
  participants: [{ user: owner.user._id }, { user: alice.user._id }, { user: bob.user._id }],
  category: 'groceries',
  ...overrides,
});

describe('POST /groups/:groupId/expenses', () => {
  // Expenses happen on a day, not at an instant: a time zone must never shift them to another day.
  it('stores the date as a calendar day (midnight UTC)', async () => {
    const res = await owner.agent.post(expensesUrl).send(equalExpense({ date: '2026-12-11' }));
    expect(res.status).toBe(201);
    expect(res.body.data.expense.date).toBe('2026-12-11T00:00:00.000Z');
  });

  it("defaults a missing date to today's calendar day in UTC, not the current instant", async () => {
    const res = await owner.agent.post(expensesUrl).send(equalExpense());
    const todayUtc = new Date().toISOString().slice(0, 10);
    expect(res.body.data.expense.date).toBe(`${todayUtc}T00:00:00.000Z`);
  });

  it('creates an equal split and returns resolved paise per person', async () => {
    const res = await alice.agent.post(expensesUrl).send(equalExpense({ amountPaise: 10_000 }));

    expect(res.status).toBe(201);
    const { expense } = res.body.data;
    expect(expense).toMatchObject({
      description: 'Groceries',
      amountPaise: 10_000,
      splitType: 'equal',
    });
    expect(expense.paidBy.name).toBe(owner.user.name);
    expect(expense.createdBy._id).toBe(alice.user._id);
    expect(expense.splits.map((s) => s.amountPaise).sort()).toEqual([3333, 3333, 3334]);
  });

  it('creates a percentage split', async () => {
    const res = await owner.agent.post(expensesUrl).send(
      equalExpense({
        splitType: 'percentage',
        participants: [
          { user: owner.user._id, value: 5000 },
          { user: alice.user._id, value: 5000 },
        ],
      }),
    );
    expect(res.status).toBe(201);
    expect(res.body.data.expense.splits.map((s) => s.amountPaise)).toEqual([15_000, 15_000]);
  });

  it('rejects exact amounts that do not add up, explaining the mismatch', async () => {
    const res = await owner.agent.post(expensesUrl).send(
      equalExpense({
        splitType: 'exact',
        participants: [
          { user: owner.user._id, value: 10_000 },
          { user: alice.user._id, value: 10_000 },
        ],
      }),
    );
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual({ expected: 30_000, actual: 20_000 });
  });

  it('rejects a participant who is not in the group', async () => {
    const outsider = await signUp();
    const res = await owner.agent
      .post(expensesUrl)
      .send(
        equalExpense({ participants: [{ user: owner.user._id }, { user: outsider.user._id }] }),
      );

    expect(res.status).toBe(400);
    expect(res.body.error.details.nonMembers).toEqual([outsider.user._id]);
  });

  it('rejects a payer who is not in the group', async () => {
    const outsider = await signUp();
    const res = await owner.agent
      .post(expensesUrl)
      .send(equalExpense({ paidBy: outsider.user._id }));
    expect(res.status).toBe(400);
  });

  it.each([
    ['a fractional amount', { amountPaise: 99.5 }, 'body.amountPaise'],
    ['a negative amount', { amountPaise: -100 }, 'body.amountPaise'],
    ['an amount sent as a string', { amountPaise: '100' }, 'body.amountPaise'],
    ['a blank description', { description: '  ' }, 'body.description'],
    ['an unknown split type', { splitType: 'random' }, 'body.splitType'],
    ['an invalid payer id', { paidBy: '123' }, 'body.paidBy'],
    ['no participants', { participants: [] }, 'body.participants'],
    ['an unknown category', { category: 'crypto' }, 'body.category'],
    ['an invalid date', { date: 'not-a-date' }, 'body.date'],
    ['a timestamp instead of a calendar date', { date: '2026-12-11T10:00:00Z' }, 'body.date'],
    ['an impossible calendar date', { date: '2026-02-30' }, 'body.date'],
  ])('returns 400 for %s', async (_label, override, path) => {
    const res = await owner.agent.post(expensesUrl).send(equalExpense(override));
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d) => d.path)).toContain(path);
  });
});

describe('itemized bills', () => {
  // A dinner bill: owner and alice share a pizza, bob has a salad; 5% GST and 10% service.
  const billExpense = (overrides = {}) => ({
    description: 'Dinner at the shack',
    amountPaise: 138_000,
    paidBy: owner.user._id,
    splitType: 'itemized',
    items: [
      { name: 'Wood-fired pizza', amountPaise: 60_000, sharedBy: [owner.user._id, alice.user._id] },
      { name: 'Craft beer', amountPaise: 30_000, sharedBy: [owner.user._id] },
      { name: 'Caesar salad', amountPaise: 30_000, sharedBy: [bob.user._id] },
    ],
    taxPaise: 6_000,
    servicePaise: 12_000,
    category: 'food',
    ...overrides,
  });
  const shareOf = (expense, member) =>
    expense.splits.find((s) => s.user._id === member.user._id)?.amountPaise;

  it('splits each item among who had it and spreads tax and service by what they ordered', async () => {
    const res = await alice.agent.post(expensesUrl).send(billExpense());

    expect(res.status).toBe(201);
    const { expense } = res.body.data;
    expect(shareOf(expense, owner)).toBe(69_000);
    expect(shareOf(expense, alice)).toBe(34_500);
    expect(shareOf(expense, bob)).toBe(34_500);
    // The bill itself is kept, so it can be shown and edited later.
    expect(expense.items.map((i) => i.name)).toEqual([
      'Wood-fired pizza',
      'Craft beer',
      'Caesar salad',
    ]);
    expect(expense.items[0].sharedBy).toEqual([owner.user._id, alice.user._id]);
    expect(expense).toMatchObject({ taxPaise: 6_000, servicePaise: 12_000 });

    const { balances } = (await owner.agent.get(`/api/groups/${group._id}/balances`)).body.data;
    expect(balances.find((b) => b.user._id === bob.user._id).netPaise).toBe(-34_500);
  });

  it('rejects a bill whose lines do not add up to the total', async () => {
    const res = await owner.agent.post(expensesUrl).send(billExpense({ amountPaise: 140_000 }));
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual({ expected: 140_000, actual: 138_000 });
  });

  it('rejects an item shared with someone outside the group', async () => {
    const outsider = await signUp();
    const res = await owner.agent.post(expensesUrl).send(
      billExpense({
        amountPaise: 1_000,
        items: [{ name: 'Tea', amountPaise: 1_000, sharedBy: [outsider.user._id] }],
        taxPaise: 0,
        servicePaise: 0,
      }),
    );
    expect(res.status).toBe(400);
    expect(res.body.error.details.nonMembers).toEqual([outsider.user._id]);
  });

  it.each([
    ['no items', { items: undefined }, 'body.items'],
    [
      'an item without a name',
      { items: [{ name: ' ', amountPaise: 100, sharedBy: [] }] },
      'body.items.0.name',
    ],
    ['negative tax', { taxPaise: -5 }, 'body.taxPaise'],
  ])('returns 400 for %s', async (_label, override, path) => {
    const res = await owner.agent.post(expensesUrl).send(billExpense(override));
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d) => d.path)).toContain(path);
  });

  it('drops the bill lines when the expense is changed to another split type', async () => {
    const created = (await owner.agent.post(expensesUrl).send(billExpense())).body.data.expense;

    const res = await owner.agent
      .put(`${expensesUrl}/${created._id}`)
      .send(equalExpense({ amountPaise: 138_000 }));

    expect(res.status).toBe(200);
    expect(res.body.data.expense.splitType).toBe('equal');
    expect(res.body.data.expense).not.toHaveProperty('items');
    expect(res.body.data.expense).not.toHaveProperty('taxPaise');
  });
});

describe('GET /groups/:groupId/expenses', () => {
  beforeEach(async () => {
    const dates = ['2026-12-01', '2026-12-03', '2026-12-02'];
    for (const [i, date] of dates.entries()) {
      await owner.agent
        .post(expensesUrl)
        .send(
          equalExpense({ description: `Expense ${i}`, date, category: i === 0 ? 'food' : 'other' }),
        )
        .expect(201);
    }
  });

  it('returns expenses newest first with pagination metadata', async () => {
    const res = await alice.agent.get(`${expensesUrl}?page=1&limit=2`);

    expect(res.status).toBe(200);
    expect(res.body.data.expenses.map((e) => e.description)).toEqual(['Expense 1', 'Expense 2']);
    expect(res.body.meta).toEqual({ page: 1, limit: 2, total: 3, totalPages: 2 });

    const page2 = await alice.agent.get(`${expensesUrl}?page=2&limit=2`);
    expect(page2.body.data.expenses.map((e) => e.description)).toEqual(['Expense 0']);
  });

  it('filters by category', async () => {
    const res = await alice.agent.get(`${expensesUrl}?category=food`);
    expect(res.body.data.expenses).toHaveLength(1);
    expect(res.body.data.expenses[0].category).toBe('food');
  });

  it('rejects invalid pagination values', async () => {
    expect((await alice.agent.get(`${expensesUrl}?limit=500`)).status).toBe(400);
    expect((await alice.agent.get(`${expensesUrl}?page=0`)).status).toBe(400);
  });
});

describe('editing and deleting expenses', () => {
  let expenseId;

  beforeEach(async () => {
    const res = await alice.agent.post(expensesUrl).send(equalExpense()).expect(201);
    expenseId = res.body.data.expense._id;
  });

  it('lets the creator replace an expense and recalculates the split', async () => {
    const res = await alice.agent
      .put(`${expensesUrl}/${expenseId}`)
      .send(equalExpense({ amountPaise: 9_000, description: 'Updated' }));

    expect(res.status).toBe(200);
    expect(res.body.data.expense.description).toBe('Updated');
    expect(res.body.data.expense.splits.map((s) => s.amountPaise)).toEqual([3000, 3000, 3000]);
  });

  it('lets the group owner edit someone else’s expense', async () => {
    const res = await owner.agent.put(`${expensesUrl}/${expenseId}`).send(equalExpense());
    expect(res.status).toBe(200);
  });

  it('forbids other members from editing or deleting it', async () => {
    expect((await bob.agent.put(`${expensesUrl}/${expenseId}`).send(equalExpense())).status).toBe(
      403,
    );
    expect((await bob.agent.delete(`${expensesUrl}/${expenseId}`)).status).toBe(403);
  });

  it('deletes the expense, then returns 404 for it', async () => {
    expect((await alice.agent.delete(`${expensesUrl}/${expenseId}`)).status).toBe(204);
    expect((await alice.agent.delete(`${expensesUrl}/${expenseId}`)).status).toBe(404);
  });

  it('cannot reach an expense through a different group', async () => {
    const other = await alice.agent.post('/api/groups').send({ name: 'Other' }).expect(201);
    const res = await alice.agent.delete(
      `/api/groups/${other.body.data.group._id}/expenses/${expenseId}`,
    );
    expect(res.status).toBe(404);
  });

  it('blocks changing an expense that involves someone who has left', async () => {
    // Remove the shared expense from beforeEach (Bob owes on it), then Bob pays only for
    // himself, so his balance is zero and he is allowed to leave.
    await alice.agent.delete(`${expensesUrl}/${expenseId}`).expect(204);
    const solo = await bob.agent
      .post(expensesUrl)
      .send(equalExpense({ paidBy: bob.user._id, participants: [{ user: bob.user._id }] }))
      .expect(201);
    await bob.agent.delete(`/api/groups/${group._id}/members/${bob.user._id}`).expect(204);

    const res = await owner.agent.delete(`${expensesUrl}/${solo.body.data.expense._id}`);
    expect(res.status).toBe(409);
  });
});
