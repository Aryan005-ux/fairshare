import { describe, it, expect, beforeAll, afterEach, afterAll } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { useTestDB } from '../helpers/db.js';
import { app, signUp, createGroupWithMembers } from '../helpers/factories.js';
import { Group } from '../../src/models/Group.js';
import { User } from '../../src/models/User.js';
import { AUTH_COOKIE_NAME, MAX_GROUP_MEMBERS } from '../../src/config/constants.js';

/**
 * Attacks and abuse a public API has to withstand, beyond the ordinary
 * "who may do what" rules covered in the feature test files.
 */

useTestDB({ beforeAll, afterEach, afterAll });

describe('forged session tokens', () => {
  it('rejects an unsigned token (alg: none), even with a real user id', async () => {
    const { user } = await signUp();
    const unsigned = jwt.sign({ sub: user._id }, null, { algorithm: 'none' });

    const res = await request(app)
      .get('/api/auth/me')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${unsigned}`);

    expect(res.status).toBe(401);
  });

  it('rejects a token whose payload was edited after signing', async () => {
    const victim = await signUp();
    const attacker = await signUp();
    const token = jwt.sign({ sub: attacker.user._id }, process.env.JWT_SECRET, {
      algorithm: 'HS256',
    });
    const [header, , signature] = token.split('.');
    const forgedPayload = Buffer.from(JSON.stringify({ sub: victim.user._id })).toString(
      'base64url',
    );

    const res = await request(app)
      .get('/api/auth/me')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${header}.${forgedPayload}.${signature}`);

    expect(res.status).toBe(401);
  });
});

describe('NoSQL injection', () => {
  it('rejects query operators in place of login credentials', async () => {
    await signUp({ email: 'asha@example.com' });

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: { $gt: '' }, password: { $gt: '' } });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('rejects query operators when adding a member by email', async () => {
    const { group, owner } = await createGroupWithMembers();
    await signUp();

    const res = await owner.agent
      .post(`/api/groups/${group._id}/members`)
      .send({ email: { $regex: '.*' } });

    expect(res.status).toBe(400);
    const stored = await Group.findById(group._id);
    expect(stored.members).toHaveLength(1);
  });
});

describe('mass assignment', () => {
  it('ignores fields a client must not set when registering', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Mallory',
      email: 'mallory@example.com',
      password: 'correct-horse-battery',
      passwordHash: 'not-a-real-hash',
      _id: '0123456789abcdef01234567',
    });

    expect(res.status).toBe(201);
    expect(res.body.data.user._id).not.toBe('0123456789abcdef01234567');
    // The real password still works, so the injected hash was not stored.
    await request(app)
      .post('/api/auth/login')
      .send({ email: 'mallory@example.com', password: 'correct-horse-battery' })
      .expect(200);
  });

  it('does not let a profile update change the email address', async () => {
    const { agent, user } = await signUp();

    const res = await agent
      .patch('/api/auth/me')
      .send({ name: 'New Name', email: 'someone-else@example.com' });

    expect(res.status).toBe(200);
    expect(res.body.data.user.email).toBe(user.email);
  });

  it('records the logged-in user as the creator, whatever the body says', async () => {
    const { group, owner, members } = await createGroupWithMembers(1);
    const [bilal] = members;

    const res = await bilal.agent.post(`/api/groups/${group._id}/expenses`).send({
      description: 'Dinner',
      amountPaise: 1000,
      paidBy: bilal.user._id,
      splitType: 'equal',
      participants: [{ user: bilal.user._id }, { user: owner.user._id }],
      createdBy: owner.user._id,
    });

    expect(res.status).toBe(201);
    expect(res.body.data.expense.createdBy._id).toBe(bilal.user._id);
    // So the real owner of the expense, not the impersonated one, controls it.
    const expenseId = res.body.data.expense._id;
    await bilal.agent.delete(`/api/groups/${group._id}/expenses/${expenseId}`).expect(204);
  });
});

describe('sensitive data', () => {
  it('never sends a password hash in any response', async () => {
    const { group, owner, members } = await createGroupWithMembers(1);
    const [bilal] = members;
    await owner.agent.post(`/api/groups/${group._id}/expenses`).send({
      description: 'Taxi',
      amountPaise: 600,
      paidBy: owner.user._id,
      splitType: 'equal',
      participants: [{ user: owner.user._id }, { user: bilal.user._id }],
    });
    await bilal.agent
      .post(`/api/groups/${group._id}/settlements`)
      .send({ from: bilal.user._id, to: owner.user._id, amountPaise: 300 });

    const responses = await Promise.all(
      [
        '/api/auth/me',
        '/api/groups',
        `/api/groups/${group._id}`,
        `/api/groups/${group._id}/expenses`,
        `/api/groups/${group._id}/balances`,
        `/api/groups/${group._id}/settlements`,
        '/api/dashboard/summary',
      ].map((url) => owner.agent.get(url).expect(200)),
    );

    for (const res of responses) {
      const body = JSON.stringify(res.body);
      expect(body).not.toMatch(/passwordHash/);
      expect(body).not.toMatch(/\$2[aby]\$/); // bcrypt hash prefix
      expect(body).not.toContain(owner.credentials.password);
    }
  });

  it('does not reveal whether an email is registered through login errors', async () => {
    await signUp({ email: 'asha@example.com', password: 'correct-horse-battery' });

    const wrongPassword = await request(app)
      .post('/api/auth/login')
      .send({ email: 'asha@example.com', password: 'wrong-password' });
    const unknownEmail = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@example.com', password: 'wrong-password' });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(unknownEmail.body).toEqual(wrongPassword.body);
  });
});

describe('resource limits', () => {
  it('rejects request bodies over 10 KB with 413', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'x'.repeat(11 * 1024), email: 'big@example.com', password: 'long-enough-1' });

    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it(`stops a group growing past ${MAX_GROUP_MEMBERS} members`, async () => {
    const { group, owner } = await createGroupWithMembers();
    // Fill the group directly in the database; adding 49 people through the API is slow.
    const fillers = await User.insertMany(
      Array.from({ length: MAX_GROUP_MEMBERS - 1 }, (_, i) => ({
        name: `Filler ${i}`,
        email: `filler${i}@example.com`,
        passwordHash: 'unused',
      })),
    );
    await Group.updateOne(
      { _id: group._id },
      { $push: { members: { $each: fillers.map((u) => ({ user: u._id, role: 'member' })) } } },
    );
    const latecomer = await signUp();

    const res = await owner.agent
      .post(`/api/groups/${group._id}/members`)
      .send({ email: latecomer.credentials.email });

    expect(res.status).toBe(409);
    expect(res.body.error.message).toMatch(String(MAX_GROUP_MEMBERS));
  });
});
