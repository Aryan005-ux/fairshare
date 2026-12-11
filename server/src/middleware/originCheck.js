import { createHash, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

export const ORIGIN_SECRET_HEADER = 'x-origin-secret';

const HEALTH_PATH = '/api/health';

/** Fixed-length digests, so timingSafeEqual can compare values of any length. */
const digest = (value) => createHash('sha256').update(value).digest();

/**
 * In production the browser talks to the frontend's domain, and Vercel's rewrite forwards
 * /api requests here with a secret header (`x-origin-secret`) that only Vercel and this API
 * know. Vercel always overwrites that header, so visitors can't supply it themselves.
 *
 * Refusing requests without it closes the route around Vercel: calling the Render URL
 * directly. That matters because, behind several proxies (TRUST_PROXY_HOPS > 1), a direct caller
 * could otherwise invent X-Forwarded-For addresses and get a fresh rate-limit bucket on
 * every login attempt.
 *
 * The health check stays open so Render can monitor the service. When ORIGIN_SECRET is not
 * set (development, tests) the check is off.
 */
export function requireOriginSecret(req, _res, next) {
  if (!env.ORIGIN_SECRET || req.path === HEALTH_PATH) return next();

  const supplied = req.get(ORIGIN_SECRET_HEADER) ?? '';
  if (timingSafeEqual(digest(supplied), digest(env.ORIGIN_SECRET))) return next();

  next(ApiError.forbidden('Requests must come through the FairShare app'));
}
