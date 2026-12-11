import { describe, it, expect, beforeAll, afterEach, afterAll } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { useTestDB } from '../helpers/db.js';
import { app, signUp } from '../helpers/factories.js';
import { User } from '../../src/models/User.js';

useTestDB({ beforeAll, afterEach, afterAll });

const validUser = { name: 'Aryan', email: 'Aryan@Example.com', password: 'correct-horse-battery' };

describe('POST /api/auth/register', () => {
  it('creates the user, sets an httpOnly session cookie and never returns the password', async () => {
    const res = await request(app).post('/api/auth/register').send(validUser);

    expect(res.status).toBe(201);
    expect(res.body.data.user).toMatchObject({ name: 'Aryan', email: 'aryan@example.com' });
    expect(res.body.data.user).not.toHaveProperty('passwordHash');

    const cookie = res.headers['set-cookie'][0];
    expect(cookie).toMatch(/^fairshare_token=/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
  });

  it('stores a bcrypt hash, not the plain password', async () => {
    await request(app).post('/api/auth/register').send(validUser).expect(201);
    const stored = await User.findOne({ email: 'aryan@example.com' }).select('+passwordHash');

    expect(stored.passwordHash).not.toBe(validUser.password);
    expect(stored.passwordHash).toMatch(/^\$2[aby]\$/);
  });

  it('rejects a duplicate email, case-insensitively, with 409', async () => {
    await request(app).post('/api/auth/register').send(validUser).expect(201);
    const res = await request(app)
      .post('/api/auth/register')
      .send({ ...validUser, email: 'ARYAN@example.com' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  it('enforces unique emails in the database itself, not just in the service', async () => {
    // Regression test for BUG-001: indexes were never built when bufferCommands was off.
    const doc = { name: 'Twin', email: 'twin@example.com', passwordHash: 'x' };
    await User.create(doc);
    await expect(User.create(doc)).rejects.toMatchObject({ code: 11000 });
  });

  it('returns 400 with field-level details for invalid input', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'A', email: 'not-an-email', password: 'short' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    const paths = res.body.error.details.map((d) => d.path);
    expect(paths).toEqual(expect.arrayContaining(['body.name', 'body.email', 'body.password']));
  });

  it('returns 400 when the body is missing entirely', async () => {
    const res = await request(app).post('/api/auth/register');
    expect(res.status).toBe(400);
  });

  it('saves an optional UPI ID at sign-up, and treats an empty one as not given', async () => {
    const withUpi = await request(app).post('/api/auth/register').send({
      name: 'Upi Person',
      email: 'upi@example.com',
      password: 'correct-horse-battery',
      upiId: '  upi.person@okhdfc ',
    });
    expect(withUpi.status).toBe(201);
    expect(withUpi.body.data.user.upiId).toBe('upi.person@okhdfc');

    const blank = await request(app).post('/api/auth/register').send({
      name: 'No Upi',
      email: 'noupi@example.com',
      password: 'correct-horse-battery',
      upiId: '',
    });
    expect(blank.status).toBe(201);
    expect(blank.body.data.user.upiId ?? null).toBeNull();
  });

  it('rejects an invalid UPI ID at sign-up without creating the account', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Bad Upi',
      email: 'badupi@example.com',
      password: 'correct-horse-battery',
      upiId: 'not a upi id',
    });
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([
      expect.objectContaining({
        path: 'body.upiId',
        message: 'Enter a valid UPI ID, like name@bank',
      }),
    ]);
    await request(app)
      .post('/api/auth/login')
      .send({ email: 'badupi@example.com', password: 'correct-horse-battery' })
      .expect(401);
  });

  it('rejects passwords longer than 72 bytes (bcrypt limit)', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ ...validUser, password: 'é'.repeat(37) }); // 37 chars but 74 bytes

    expect(res.status).toBe(400);
    expect(res.body.error.details[0].message).toMatch(/72 bytes/);
  });
});

describe('POST /api/auth/login', () => {
  it('logs in with correct credentials and sets the cookie', async () => {
    const { credentials } = await signUp();
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: credentials.email, password: credentials.password });

    expect(res.status).toBe(200);
    expect(res.body.data.user.email).toBe(credentials.email);
    expect(res.headers['set-cookie'][0]).toMatch(/^fairshare_token=/);
  });

  it('returns the same 401 message for a wrong password and an unknown email', async () => {
    const { credentials } = await signUp();
    const wrongPassword = await request(app)
      .post('/api/auth/login')
      .send({ email: credentials.email, password: 'wrong-password' });
    const unknownEmail = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@example.com', password: 'whatever-password' });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body.error.message).toBe(unknownEmail.body.error.message);
  });
});

describe('session handling', () => {
  it('GET /me returns 401 without a cookie', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('GET /me returns the current user with a valid session', async () => {
    const { agent, user } = await signUp();
    const res = await agent.get('/api/auth/me');

    expect(res.status).toBe(200);
    expect(res.body.data.user._id).toBe(user._id);
  });

  it('rejects a token signed with a different secret', async () => {
    const { user } = await signUp();
    const forged = jwt.sign({ sub: user._id }, 'attacker-secret-that-is-long-enough!!');
    const res = await request(app).get('/api/auth/me').set('Cookie', `fairshare_token=${forged}`);
    expect(res.status).toBe(401);
  });

  it('rejects an expired token', async () => {
    const { user } = await signUp();
    const expired = jwt.sign({ sub: user._id }, process.env.JWT_SECRET, { expiresIn: -10 });
    const res = await request(app).get('/api/auth/me').set('Cookie', `fairshare_token=${expired}`);
    expect(res.status).toBe(401);
  });

  it('rejects a valid token whose user has been deleted', async () => {
    const { agent, user } = await signUp();
    await User.deleteOne({ _id: user._id });
    const res = await agent.get('/api/auth/me');
    expect(res.status).toBe(401);
  });

  it('logout clears the cookie so later requests are unauthenticated', async () => {
    const { agent } = await signUp();
    const logout = await agent.post('/api/auth/logout');
    expect(logout.status).toBe(204);

    const me = await agent.get('/api/auth/me');
    expect(me.status).toBe(401);
  });
});

describe('PATCH /api/auth/me', () => {
  it('updates the name and UPI ID', async () => {
    const { agent } = await signUp();
    const res = await agent
      .patch('/api/auth/me')
      .send({ name: 'New Name', upiId: 'new.name@okhdfc' });

    expect(res.status).toBe(200);
    expect(res.body.data.user).toMatchObject({ name: 'New Name', upiId: 'new.name@okhdfc' });
  });

  it('clears the UPI ID when given an empty string', async () => {
    const { agent } = await signUp();
    await agent.patch('/api/auth/me').send({ upiId: 'me@okaxis' }).expect(200);
    const res = await agent.patch('/api/auth/me').send({ upiId: '' });
    expect(res.body.data.user.upiId).toBeNull();
  });

  it('rejects an invalid UPI ID and an empty update', async () => {
    const { agent } = await signUp();
    const badUpi = await agent.patch('/api/auth/me').send({ upiId: 'not a upi id' });
    const empty = await agent.patch('/api/auth/me').send({});

    expect(badUpi.status).toBe(400);
    expect(empty.status).toBe(400);
  });
});
