import { describe, it, expect, beforeAll, afterEach, afterAll } from 'vitest';
import request from 'supertest';
import { useTestDB } from '../helpers/db.js';
import { app, signUp, createGroupWithMembers } from '../helpers/factories.js';
import { Expense } from '../../src/models/Expense.js';
import { Group } from '../../src/models/Group.js';

useTestDB({ beforeAll, afterEach, afterAll });

/** Owner pays `amountPaise` split equally between owner and `member`. */
async function addSharedExpense(owner, member, groupId, amountPaise = 1000) {
  await owner.agent
    .post(`/api/groups/${groupId}/expenses`)
    .send({
      description: 'Dinner',
      amountPaise,
      paidBy: owner.user._id,
      splitType: 'equal',
      participants: [{ user: owner.user._id }, { user: member.user._id }],
    })
    .expect(201);
}

describe('creating and listing groups', () => {
  it('requires authentication', async () => {
    expect((await request(app).get('/api/groups')).status).toBe(401);
    expect((await request(app).post('/api/groups').send({ name: 'x' })).status).toBe(401);
  });

  it('creates a group with the creator as its owner', async () => {
    const { agent, user } = await signUp();
    const res = await agent.post('/api/groups').send({ name: '  Flat 4B  ', description: 'Rent' });

    expect(res.status).toBe(201);
    expect(res.body.data.group).toMatchObject({
      name: 'Flat 4B',
      description: 'Rent',
      myRole: 'owner',
    });
    expect(res.body.data.group.members).toEqual([
      expect.objectContaining({ role: 'owner', user: expect.objectContaining({ _id: user._id }) }),
    ]);
  });

  it('rejects an empty group name', async () => {
    const { agent } = await signUp();
    const res = await agent.post('/api/groups').send({ name: '   ' });
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].path).toBe('body.name');
  });

  it("lists only the user's own groups, with member count and balance", async () => {
    const { owner, members } = await createGroupWithMembers(2);
    const outsider = await signUp();
    await outsider.agent.post('/api/groups').send({ name: 'Not shared' }).expect(201);

    const res = await members[0].agent.get('/api/groups');

    expect(res.status).toBe(200);
    expect(res.body.data.groups).toHaveLength(1);
    expect(res.body.data.groups[0]).toMatchObject({
      name: 'Goa Trip',
      memberCount: 3,
      myRole: 'member',
      myNetPaise: 0,
    });
    expect((await owner.agent.get('/api/groups')).body.data.groups[0].myRole).toBe('owner');
  });
});

describe('group access control', () => {
  it('returns 403 to a logged-in user who is not a member', async () => {
    const { group } = await createGroupWithMembers();
    const outsider = await signUp();
    const res = await outsider.agent.get(`/api/groups/${group._id}`);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('returns 404 for a group that does not exist and 400 for a malformed id', async () => {
    const { agent } = await signUp();
    expect((await agent.get('/api/groups/507f1f77bcf86cd799439011')).status).toBe(404);
    expect((await agent.get('/api/groups/not-an-id')).status).toBe(400);
  });

  it('blocks non-members from nested resources too', async () => {
    const { group } = await createGroupWithMembers();
    const outsider = await signUp();
    expect((await outsider.agent.get(`/api/groups/${group._id}/expenses`)).status).toBe(403);
    expect((await outsider.agent.get(`/api/groups/${group._id}/balances`)).status).toBe(403);
  });

  it('lets only the owner rename the group', async () => {
    const { group, owner, members } = await createGroupWithMembers(1);

    const byMember = await members[0].agent
      .patch(`/api/groups/${group._id}`)
      .send({ name: 'Hacked' });
    expect(byMember.status).toBe(403);

    const byOwner = await owner.agent.patch(`/api/groups/${group._id}`).send({ name: 'Goa 2026' });
    expect(byOwner.status).toBe(200);
    expect(byOwner.body.data.group.name).toBe('Goa 2026');
  });
});

describe('adding members', () => {
  it('adds an existing user by email (case-insensitive)', async () => {
    const { group, owner } = await createGroupWithMembers();
    const friend = await signUp({ email: 'friend@example.com' });

    const res = await owner.agent
      .post(`/api/groups/${group._id}/members`)
      .send({ email: 'FRIEND@example.com' });

    expect(res.status).toBe(201);
    expect(res.body.data.group.members.map((m) => m.user._id)).toContain(friend.user._id);
  });

  it('returns 404 for an email with no account', async () => {
    const { group, owner } = await createGroupWithMembers();
    const res = await owner.agent
      .post(`/api/groups/${group._id}/members`)
      .send({ email: 'ghost@example.com' });
    expect(res.status).toBe(404);
  });

  it('returns 409 when the person is already a member', async () => {
    const { group, owner, members } = await createGroupWithMembers(1);
    const res = await owner.agent
      .post(`/api/groups/${group._id}/members`)
      .send({ email: members[0].credentials.email });
    expect(res.status).toBe(409);
  });

  it('returns 403 when a non-owner tries to add someone', async () => {
    const { group, members } = await createGroupWithMembers(1);
    const friend = await signUp();
    const res = await members[0].agent
      .post(`/api/groups/${group._id}/members`)
      .send({ email: friend.credentials.email });
    expect(res.status).toBe(403);
  });

  it('adds a person only once when the request is sent several times at once', async () => {
    const { group, owner } = await createGroupWithMembers();
    const friend = await signUp();

    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        owner.agent
          .post(`/api/groups/${group._id}/members`)
          .send({ email: friend.credentials.email }),
      ),
    );

    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409]);
    const stored = await Group.findById(group._id).lean();
    expect(stored.members).toHaveLength(2);
  });
});

describe('removing members', () => {
  it('does not undo an add that happens while someone is being removed', async () => {
    const { group, owner, members } = await createGroupWithMembers(1);
    const [leaving] = members;
    const joining = await signUp();

    const [removed, added] = await Promise.all([
      owner.agent.delete(`/api/groups/${group._id}/members/${leaving.user._id}`),
      owner.agent
        .post(`/api/groups/${group._id}/members`)
        .send({ email: joining.credentials.email }),
    ]);

    expect([removed.status, added.status]).toEqual([204, 201]);
    const stored = await Group.findById(group._id).lean();
    expect(stored.members.map((m) => String(m.user)).sort()).toEqual(
      [owner.user._id, joining.user._id].sort(),
    );
  });

  it('lets the owner remove a settled member', async () => {
    const { group, owner, members } = await createGroupWithMembers(1);
    const res = await owner.agent.delete(`/api/groups/${group._id}/members/${members[0].user._id}`);

    expect(res.status).toBe(204);
    expect((await members[0].agent.get(`/api/groups/${group._id}`)).status).toBe(403);
  });

  it('lets a member leave, but not remove someone else', async () => {
    const { group, members } = await createGroupWithMembers(2);
    const [alice, bob] = members;

    const removeOther = await alice.agent.delete(
      `/api/groups/${group._id}/members/${bob.user._id}`,
    );
    expect(removeOther.status).toBe(403);

    const leave = await alice.agent.delete(`/api/groups/${group._id}/members/${alice.user._id}`);
    expect(leave.status).toBe(204);
  });

  it('does not let the owner leave their own group', async () => {
    const { group, owner } = await createGroupWithMembers(1);
    const res = await owner.agent.delete(`/api/groups/${group._id}/members/${owner.user._id}`);
    expect(res.status).toBe(400);
  });

  it('blocks removing a member with an unsettled balance', async () => {
    const { group, owner, members } = await createGroupWithMembers(1);
    await addSharedExpense(owner, members[0], group._id, 1000);

    const res = await owner.agent.delete(`/api/groups/${group._id}/members/${members[0].user._id}`);

    expect(res.status).toBe(409);
    expect(res.body.error.details).toEqual({ netPaise: -500 });
  });
});

describe('deleting a group', () => {
  it('is blocked while balances are unsettled', async () => {
    const { group, owner, members } = await createGroupWithMembers(1);
    await addSharedExpense(owner, members[0], group._id);

    const res = await owner.agent.delete(`/api/groups/${group._id}`);
    expect(res.status).toBe(409);
  });

  it('deletes a settled group and its expenses', async () => {
    const { group, owner, members } = await createGroupWithMembers(1);
    await addSharedExpense(owner, members[0], group._id, 1000);
    // Recorded by the receiver, so it counts at once.
    await owner.agent
      .post(`/api/groups/${group._id}/settlements`)
      .send({ from: members[0].user._id, to: owner.user._id, amountPaise: 500 })
      .expect(201);

    const res = await owner.agent.delete(`/api/groups/${group._id}`);

    expect(res.status).toBe(204);
    expect((await owner.agent.get(`/api/groups/${group._id}`)).status).toBe(404);
    expect(await Expense.countDocuments({ group: group._id })).toBe(0);
  });

  it('can only be done by the owner', async () => {
    const { group, members } = await createGroupWithMembers(1);
    expect((await members[0].agent.delete(`/api/groups/${group._id}`)).status).toBe(403);
  });
});
