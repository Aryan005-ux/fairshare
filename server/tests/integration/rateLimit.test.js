import { describe, it, expect, vi, beforeAll } from 'vitest';
import express from 'express';
import request from 'supertest';

/**
 * The login rate limiter switches itself off under NODE_ENV=test (otherwise the rest of the
 * suite, which logs in hundreds of times, would hit it). Here it is loaded with that switch
 * off, so this test exercises the real limiter configuration and its error response.
 */
let limitedApp;

beforeAll(async () => {
  vi.resetModules();
  vi.doMock('../../src/config/env.js', async (importOriginal) => {
    const { env } = await importOriginal();
    return { env: { ...env, isTest: false } };
  });
  // Import both from the same fresh module graph, so they share one ApiError class.
  const { authRateLimiter } = await import('../../src/middleware/rateLimiter.js');
  const { errorHandler } = await import('../../src/middleware/errorHandler.js');
  vi.doUnmock('../../src/config/env.js');

  limitedApp = express();
  limitedApp.post('/api/auth/login', authRateLimiter, (_req, res) => res.status(401).end());
  limitedApp.get('/api/health', (_req, res) => res.json({ ok: true }));
  limitedApp.use(errorHandler);
});

describe('login rate limit', () => {
  it('allows 20 attempts per window, then answers 429 in the standard error format', async () => {
    for (let attempt = 1; attempt <= 20; attempt += 1) {
      await request(limitedApp).post('/api/auth/login').expect(401);
    }

    const blocked = await request(limitedApp).post('/api/auth/login');

    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({
      success: false,
      error: {
        code: 'TOO_MANY_REQUESTS',
        message: 'Too many attempts. Please try again in a few minutes.',
      },
    });
    expect(blocked.headers['retry-after']).toMatch(/^\d+$/);
    expect(blocked.headers.ratelimit).toMatch(/r=0/);

    // Only the protected route is limited.
    await request(limitedApp).get('/api/health').expect(200);
  });
});
