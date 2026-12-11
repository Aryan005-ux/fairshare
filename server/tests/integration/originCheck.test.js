import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest';
import request from 'supertest';

/**
 * In production, Vercel's rewrite adds a secret header to every /api request it forwards.
 * Requests without it (someone calling the Render URL directly) must be refused, except the
 * health check that Render itself calls.
 */
const SECRET = 'a'.repeat(24) + '-origin-secret-for-tests';

let createApp;
let testEnv;

beforeAll(async () => {
  vi.resetModules();
  vi.doMock('../../src/config/env.js', async (importOriginal) => {
    const { env } = await importOriginal();
    testEnv = { ...env }; // mutable copy, so each test can turn the check on or off
    return { env: testEnv };
  });
  ({ createApp } = await import('../../src/app.js'));
  vi.doUnmock('../../src/config/env.js');
});

afterEach(() => {
  testEnv.ORIGIN_SECRET = undefined;
});

describe('origin secret (ORIGIN_SECRET)', () => {
  it('is off when no secret is configured, as in development', async () => {
    // Reaches the auth check instead of being refused at the door.
    await request(createApp()).get('/api/auth/me').expect(401);
  });

  describe('when a secret is configured', () => {
    it('refuses a request that skipped the proxy', async () => {
      testEnv.ORIGIN_SECRET = SECRET;
      const res = await request(createApp()).get('/api/auth/me').expect(403);

      expect(res.body).toEqual({
        success: false,
        error: { code: 'FORBIDDEN', message: 'Requests must come through the FairShare app' },
      });
    });

    it.each([
      ['a wrong value of the same length', SECRET.replace('a', 'b')],
      ['a shorter value', 'short'],
      ['an empty value', ''],
    ])('refuses %s', async (_label, value) => {
      testEnv.ORIGIN_SECRET = SECRET;
      await request(createApp()).get('/api/auth/me').set('x-origin-secret', value).expect(403);
    });

    it('lets a request with the right secret through to the API', async () => {
      testEnv.ORIGIN_SECRET = SECRET;
      await request(createApp()).get('/api/auth/me').set('x-origin-secret', SECRET).expect(401);
    });

    it('keeps the health check open for Render', async () => {
      testEnv.ORIGIN_SECRET = SECRET;
      const res = await request(createApp()).get('/api/health').expect(200);

      expect(res.body.data.status).toBe('ok');
    });
  });
});
