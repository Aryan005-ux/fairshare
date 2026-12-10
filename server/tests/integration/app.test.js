import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { startTestDB, stopTestDB } from '../helpers/db.js';

const app = createApp();

describe('GET /api/health', () => {
  it('reports the database as disconnected before a connection exists', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.database).toBe('disconnected');
  });

  describe('with a database connection', () => {
    beforeAll(startTestDB);
    afterAll(stopTestDB);

    it('reports the database as connected', async () => {
      const res = await request(app).get('/api/health');

      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ status: 'ok', database: 'connected' });
    });
  });
});

describe('error handling', () => {
  it('returns 404 in the standard error format for unknown routes', async () => {
    const res = await request(app).get('/api/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      success: false,
      error: { code: 'NOT_FOUND', message: 'Route GET /api/does-not-exist not found' },
    });
  });

  it('returns 400 for a malformed JSON body', async () => {
    const res = await request(app)
      .post('/api/health')
      .set('Content-Type', 'application/json')
      .send('{"broken": ');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('BAD_REQUEST');
  });

  it('returns 503 quickly when the database is unavailable', async () => {
    // No connection is open in this block, so any query fails immediately.
    const started = Date.now();
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'someone@example.com', password: 'any-password' });

    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it('sets security headers via helmet', async () => {
    const res = await request(app).get('/api/health');

    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});
