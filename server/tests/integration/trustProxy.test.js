import { describe, it, expect, vi, beforeAll } from 'vitest';
import request from 'supertest';

/**
 * Behind proxies, req.ip must be the visitor's address, or every visitor shares one
 * rate-limit bucket (the proxy's IP). Each proxy appends the address it received the request
 * from to X-Forwarded-For, so with N trusted hops Express takes the Nth address from the right.
 */
let createApp;
let testEnv;

beforeAll(async () => {
  vi.resetModules();
  vi.doMock('../../src/config/env.js', async (importOriginal) => {
    const { env } = await importOriginal();
    testEnv = { ...env }; // mutable copy, so each test can choose the hop count
    return { env: testEnv };
  });
  ({ createApp } = await import('../../src/app.js'));
  vi.doUnmock('../../src/config/env.js');
});

/** The IP a freshly built app sees for a request arriving with this X-Forwarded-For chain. */
async function ipSeen(hops, chain) {
  testEnv.TRUST_PROXY_HOPS = hops;
  const app = createApp();
  let seen;
  app.get('/__ip', (req, res) => {
    seen = req.ip;
    res.end();
  });
  // createApp() ends with the 404 handler, so move this probe route in front of it.
  app.router.stack.unshift(app.router.stack.pop());
  await request(app).get('/__ip').set('X-Forwarded-For', chain).expect(200);
  return seen;
}

describe('trust proxy hops (TRUST_PROXY_HOPS)', () => {
  // visitor (203.0.113.7) → Vercel (76.76.21.9) → Render's load balancer → app
  const chain = '203.0.113.7, 76.76.21.9';

  it('with 1 hop, mistakes the Vercel proxy for the visitor', async () => {
    expect(await ipSeen(1, chain)).toBe('76.76.21.9');
  });

  it('with 2 hops, sees the real visitor through Vercel and Render', async () => {
    expect(await ipSeen(2, chain)).toBe('203.0.113.7');
  });
});
