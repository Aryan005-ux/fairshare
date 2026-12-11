import { describe, it, expect, beforeAll, afterEach, afterAll, beforeEach } from 'vitest';
import { useTestDB } from '../helpers/db.js';
import { createGroupWithMembers, signUp } from '../helpers/factories.js';
import { Settlement } from '../../src/models/Settlement.js';

useTestDB({ beforeAll, afterEach, afterAll });

/**
 * End-to-end scenario: a 4-person trip, worked out by hand.
 *
 *   1. Hotel ₹9,000 paid by A, shares A:2 B:1 C:1  → B owes A 2,250 · C owes A 2,250
 *   2. Dinner ₹2,400 paid by B, equal A B C D      → A, C, D each owe B 600
 *   3. Cab ₹1,000 paid by C, exact A 300 · D 700   → A owes C 300 · D owes C 700
 *   4. Snacks ₹100 paid by D, 50% A · 25% B · 25% C → A owes D 50 · B, C each owe D 25
 *
 *   Net:  A +3,550 · B −475 · C −1,875 · D −1,200   (sums to zero)
 *   Pairs with a balance: A-B, A-C, A-D, B-C, B-D, C-D → 6 payments without simplification
 *   Simplified: C → A 1,875 · D → A 1,200 · B → A 475  → 3 payments
 */
let group;
let A;
let B;
let C;
let D;

const url = (path = '') => `/api/groups/${group._id}${path}`;

async function addExpense(actor, body) {
  await actor.agent.post(url('/expenses')).send(body).expect(201);
}

beforeEach(async () => {
  ({
    group,
    owner: A,
    members: [B, C, D],
  } = await createGroupWithMembers(3));
  const id = (p) => p.user._id;

  await addExpense(A, {
    description: 'Hotel',
    amountPaise: 900_000,
    paidBy: id(A),
    splitType: 'shares',
    participants: [
      { user: id(A), value: 2 },
      { user: id(B), value: 1 },
      { user: id(C), value: 1 },
    ],
    category: 'accommodation',
  });
  await addExpense(B, {
    description: 'Dinner',
    amountPaise: 240_000,
    paidBy: id(B),
    splitType: 'equal',
    participants: [A, B, C, D].map((p) => ({ user: id(p) })),
    category: 'food',
  });
  await addExpense(C, {
    description: 'Cab',
    amountPaise: 100_000,
    paidBy: id(C),
    splitType: 'exact',
    participants: [
      { user: id(A), value: 30_000 },
      { user: id(D), value: 70_000 },
    ],
    category: 'transport',
  });
  await addExpense(D, {
    description: 'Snacks',
    amountPaise: 10_000,
    paidBy: id(D),
    splitType: 'percentage',
    participants: [
      { user: id(A), value: 5000 },
      { user: id(B), value: 2500 },
      { user: id(C), value: 2500 },
    ],
    category: 'food',
  });
});

const netByName = (balances) => Object.fromEntries(balances.map((b) => [b.user.name, b.netPaise]));
const paymentsByName = (payments) =>
  payments.map((p) => `${p.from.name} → ${p.to.name}: ${p.amountPaise}`);

describe('GET /groups/:groupId/balances', () => {
  it('computes exact net balances for every member', async () => {
    const res = await B.agent.get(url('/balances'));

    expect(res.status).toBe(200);
    expect(netByName(res.body.data.balances)).toEqual({
      [A.user.name]: 355_000,
      [B.user.name]: -47_500,
      [C.user.name]: -187_500,
      [D.user.name]: -120_000,
    });
    // Sorted from most owed to most owing.
    expect(res.body.data.balances.map((b) => b.netPaise)).toEqual([
      355_000, -47_500, -120_000, -187_500,
    ]);
  });

  it('suggests the simplified payments and reports how many were saved', async () => {
    const res = await C.agent.get(url('/balances'));

    expect(paymentsByName(res.body.data.suggestedPayments)).toEqual([
      `${C.user.name} → ${A.user.name}: 187500`,
      `${D.user.name} → ${A.user.name}: 120000`,
      `${B.user.name} → ${A.user.name}: 47500`,
    ]);
    expect(res.body.data.stats).toEqual({
      paymentsWithoutSimplification: 6,
      paymentsWithSimplification: 3,
      provablyMinimal: true,
    });
    // The unsimplified picture behind the "6": every pair that still owes each other.
    expect(res.body.data.pairwiseDebts).toHaveLength(6);
    expect(res.body.data.pairwiseDebts.every((d) => d.from.name && d.to.name)).toBe(true);
  });

  it('includes UPI IDs so the client can build payment links', async () => {
    await A.agent.patch('/api/auth/me').send({ upiId: 'a.owner@okhdfc' }).expect(200);
    const res = await B.agent.get(url('/balances'));
    const payee = res.body.data.suggestedPayments.find((p) => p.from.name === B.user.name).to;
    expect(payee.upiId).toBe('a.owner@okhdfc');
  });

  it('reaches zero for everyone after the suggested payments are recorded', async () => {
    const { suggestedPayments } = (await A.agent.get(url('/balances'))).body.data;

    for (const payment of suggestedPayments) {
      // Recorded by the receiver (A), which is allowed.
      await A.agent
        .post(url('/settlements'))
        .send({ from: payment.from._id, to: payment.to._id, amountPaise: payment.amountPaise })
        .expect(201);
    }

    const after = (await A.agent.get(url('/balances'))).body.data;
    expect(after.balances.every((b) => b.netPaise === 0)).toBe(true);
    expect(after.suggestedPayments).toEqual([]);
    expect(after.stats.paymentsWithSimplification).toBe(0);
  });
});

describe('settlements', () => {
  it('counts a payment recorded by the receiver at once', async () => {
    const res = await A.agent
      .post(url('/settlements'))
      .send({ from: B.user._id, to: A.user._id, amountPaise: 47_500, note: 'UPI' });

    expect(res.status).toBe(201);
    expect(res.body.data.settlement).toMatchObject({
      amountPaise: 47_500,
      note: 'UPI',
      status: 'confirmed',
    });
    expect(res.body.data.settlement.from.name).toBe(B.user.name);

    const balances = (await B.agent.get(url('/balances'))).body.data.balances;
    expect(netByName(balances)[B.user.name]).toBe(0);
  });

  it('stores payment dates as calendar days, defaulting to today in UTC', async () => {
    const dated = await B.agent
      .post(url('/settlements'))
      .send({ from: B.user._id, to: A.user._id, amountPaise: 100, date: '2026-12-11' });
    const undated = await B.agent
      .post(url('/settlements'))
      .send({ from: B.user._id, to: A.user._id, amountPaise: 100 });

    expect(dated.body.data.settlement.date).toBe('2026-12-11T00:00:00.000Z');
    const todayUtc = new Date().toISOString().slice(0, 10);
    expect(undated.body.data.settlement.date).toBe(`${todayUtc}T00:00:00.000Z`);
  });

  it('forbids recording a payment between two other people', async () => {
    const res = await D.agent
      .post(url('/settlements'))
      .send({ from: B.user._id, to: A.user._id, amountPaise: 100 });
    expect(res.status).toBe(403);
  });

  it('rejects paying yourself, non-members and invalid amounts', async () => {
    const outsider = await signUp();
    const self = await B.agent
      .post(url('/settlements'))
      .send({ from: B.user._id, to: B.user._id, amountPaise: 100 });
    const nonMember = await B.agent
      .post(url('/settlements'))
      .send({ from: B.user._id, to: outsider.user._id, amountPaise: 100 });
    const zero = await B.agent
      .post(url('/settlements'))
      .send({ from: B.user._id, to: A.user._id, amountPaise: 0 });

    expect(self.status).toBe(400);
    expect(nonMember.status).toBe(400);
    expect(zero.status).toBe(400);
  });

  it('lets the person named as receiving a payment remove it, but no other member', async () => {
    // B claims to have paid C. C (not the owner) never got the money and can dispute it.
    const created = await B.agent
      .post(url('/settlements'))
      .send({ from: B.user._id, to: C.user._id, amountPaise: 60_000 })
      .expect(201);
    const settlementId = created.body.data.settlement._id;

    expect((await D.agent.delete(url(`/settlements/${settlementId}`))).status).toBe(403);
    expect((await C.agent.delete(url(`/settlements/${settlementId}`))).status).toBe(204);
  });

  it('lists payments and lets the creator undo one', async () => {
    const created = await B.agent
      .post(url('/settlements'))
      .send({ from: B.user._id, to: A.user._id, amountPaise: 47_500 })
      .expect(201);
    const settlementId = created.body.data.settlement._id;

    const list = await C.agent.get(url('/settlements'));
    expect(list.body.data.settlements).toHaveLength(1);
    expect(list.body.meta.total).toBe(1);

    expect((await C.agent.delete(url(`/settlements/${settlementId}`))).status).toBe(403);
    expect((await B.agent.delete(url(`/settlements/${settlementId}`))).status).toBe(204);

    const balances = (await B.agent.get(url('/balances'))).body.data.balances;
    expect(netByName(balances)[B.user.name]).toBe(-47_500);
  });
});

describe('payment confirmation', () => {
  async function payerRecords(amountPaise = 47_500) {
    const res = await B.agent
      .post(url('/settlements'))
      .send({ from: B.user._id, to: A.user._id, amountPaise, note: 'GPay' })
      .expect(201);
    return res.body.data.settlement;
  }
  const respond = (actor, settlementId, status) =>
    actor.agent.patch(url(`/settlements/${settlementId}`)).send({ status });
  const netOf = async (person) =>
    netByName((await A.agent.get(url('/balances'))).body.data.balances)[person.user.name];

  it("keeps a payment recorded by the payer pending, without changing anyone's balance", async () => {
    const settlement = await payerRecords();

    expect(settlement.status).toBe('pending');
    expect(await netOf(B)).toBe(-47_500);
    expect(await netOf(A)).toBe(355_000);

    const summary = (await C.agent.get(url('/balances'))).body.data;
    expect(summary.pendingPayments).toHaveLength(1);
    expect(summary.pendingPayments[0]).toMatchObject({
      _id: settlement._id,
      amountPaise: 47_500,
      from: { name: B.user.name },
      to: { name: A.user.name },
    });
  });

  it('counts the payment once the receiver confirms it', async () => {
    const settlement = await payerRecords();

    const res = await respond(A, settlement._id, 'confirmed');

    expect(res.status).toBe(200);
    expect(res.body.data.settlement.status).toBe('confirmed');
    expect(await netOf(B)).toBe(0);
    expect((await A.agent.get(url('/balances'))).body.data.pendingPayments).toEqual([]);
  });

  it('leaves balances unchanged when the receiver rejects it, and keeps it in the history', async () => {
    const settlement = await payerRecords();

    const res = await respond(A, settlement._id, 'rejected');

    expect(res.status).toBe(200);
    expect(await netOf(B)).toBe(-47_500);
    const list = (await B.agent.get(url('/settlements'))).body.data.settlements;
    expect(list.map((s) => s.status)).toEqual(['rejected']);
  });

  it('only lets the receiver answer, and only once', async () => {
    const settlement = await payerRecords();

    expect((await respond(B, settlement._id, 'confirmed')).status).toBe(403); // the payer
    expect((await respond(C, settlement._id, 'confirmed')).status).toBe(403); // a bystander
    expect((await respond(A, settlement._id, 'confirmed')).status).toBe(200);

    const again = await respond(A, settlement._id, 'rejected');
    expect(again.status).toBe(409);
    expect(again.body.error.message).toBe('This payment has already been confirmed');
    expect(await netOf(B)).toBe(0);
  });

  it('applies exactly one answer when confirm and reject arrive together', async () => {
    // Checked under load after Code0 claimed both answers could apply (CODE0_LOG.md,
    // Activity 3): the filtered findOneAndUpdate is atomic, so only one ever matches.
    for (let round = 0; round < 30; round += 1) {
      const settlement = await payerRecords(1_000 + round);
      const answers = Array.from({ length: 10 }, (_, i) => (i % 2 ? 'rejected' : 'confirmed'));

      const results = await Promise.all(answers.map((a) => respond(A, settlement._id, a)));

      const winners = results.filter((r) => r.status === 200);
      expect(winners).toHaveLength(1);
      expect(results.filter((r) => r.status === 409)).toHaveLength(9);
      const stored = await Settlement.findById(settlement._id).lean();
      expect(stored.status).toBe(winners[0].body.data.settlement.status);
    }
  });

  it('rejects an unknown status and an unknown payment', async () => {
    const settlement = await payerRecords();

    expect((await respond(A, settlement._id, 'pending')).status).toBe(400);
    expect((await respond(A, '507f1f77bcf86cd799439011', 'confirmed')).status).toBe(404);
  });

  it("shows payments waiting for the receiver on the receiver's dashboard only", async () => {
    const settlement = await payerRecords();

    const forA = (await A.agent.get('/api/dashboard/summary')).body.data.pendingConfirmations;
    const forB = (await B.agent.get('/api/dashboard/summary')).body.data.pendingConfirmations;
    expect(forA).toHaveLength(1);
    expect(forA[0]).toMatchObject({
      _id: settlement._id,
      amountPaise: 47_500,
      from: { name: B.user.name },
      group: { name: 'Goa Trip' },
    });
    expect(forB).toEqual([]);

    await respond(A, settlement._id, 'confirmed').expect(200);
    expect((await A.agent.get('/api/dashboard/summary')).body.data.pendingConfirmations).toEqual(
      [],
    );
  });

  it("doesn't let someone leave while a payment involving them is pending", async () => {
    // D settles up in full, but A hasn't confirmed yet: D's confirmed balance is still owed.
    const owed = -(await netOf(D));
    const created = await D.agent
      .post(url('/settlements'))
      .send({ from: D.user._id, to: A.user._id, amountPaise: owed })
      .expect(201);

    const blocked = await D.agent.delete(url(`/members/${D.user._id}`));
    expect(blocked.status).toBe(409);

    await respond(A, created.body.data.settlement._id, 'confirmed').expect(200);
    // Confirmed: D now owes nothing to A, though D still has other debts in this scenario.
    expect(await netOf(D)).toBe(0);
  });

  it('counts payments recorded before confirmation existed (no status) as confirmed', async () => {
    await Settlement.collection.insertOne({
      group: new Settlement.base.Types.ObjectId(group._id),
      from: new Settlement.base.Types.ObjectId(B.user._id),
      to: new Settlement.base.Types.ObjectId(A.user._id),
      amountPaise: 47_500,
      note: '',
      date: new Date(),
      createdBy: new Settlement.base.Types.ObjectId(B.user._id),
    });

    expect(await netOf(B)).toBe(0);
    const list = (await B.agent.get(url('/settlements'))).body.data.settlements;
    expect(list[0].status).toBe('confirmed');
  });
});

describe('GET /dashboard/summary', () => {
  it("totals the user's position across all groups", async () => {
    // A second group where A owes B ₹100.
    const second = await B.agent.post('/api/groups').send({ name: 'Office lunch' }).expect(201);
    const secondId = second.body.data.group._id;
    await B.agent
      .post(`/api/groups/${secondId}/members`)
      .send({ email: A.credentials.email })
      .expect(201);
    await B.agent
      .post(`/api/groups/${secondId}/expenses`)
      .send({
        description: 'Lunch',
        amountPaise: 20_000,
        paidBy: B.user._id,
        splitType: 'equal',
        participants: [{ user: A.user._id }, { user: B.user._id }],
      })
      .expect(201);

    const res = await A.agent.get('/api/dashboard/summary');

    expect(res.status).toBe(200);
    expect(res.body.data.groupCount).toBe(2);
    expect(res.body.data.totals).toEqual({
      youAreOwedPaise: 355_000,
      youOwePaise: 10_000,
      netPaise: 345_000,
    });
    expect(res.body.data.recentActivity[0]).toMatchObject({
      type: 'expense',
      description: 'Lunch',
      myShare: 10_000,
    });
  });

  it('returns zeros for a user with no groups', async () => {
    const newcomer = await signUp();
    const res = await newcomer.agent.get('/api/dashboard/summary');
    expect(res.body.data).toEqual({
      totals: { youAreOwedPaise: 0, youOwePaise: 0, netPaise: 0 },
      groupCount: 0,
      recentActivity: [],
      pendingConfirmations: [],
    });
  });
});
