import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

const FIFTEEN_MINUTES = 15 * 60 * 1000;

/** In-memory limiter (fine for a single server instance) that answers in our error format. */
function createLimiter({ limit, message, keyGenerator, skipSuccessfulRequests = false }) {
  return rateLimit({
    windowMs: FIFTEEN_MINUTES,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: () => env.isTest,
    skipSuccessfulRequests,
    ...(keyGenerator && { keyGenerator }),
    handler: (_req, _res, next) => next(new ApiError(429, 'TOO_MANY_REQUESTS', message)),
  });
}

/** Slows down password guessing on login/register: 20 attempts per 15 minutes per IP. */
export const authRateLimiter = createLimiter({
  limit: 20,
  message: 'Too many attempts. Please try again in a few minutes.',
});

/**
 * Failed logins per account: 10 per 15 minutes, whatever IP they come from. The per-IP limit
 * depends on X-Forwarded-For, and a visitor can still put a fake address there that reaches the
 * API through Vercel (see docs/DEPLOYMENT.md), so this is what actually caps password guessing
 * against one account. Successful logins don't count. Runs after validation, so the email is
 * already trimmed and lowercased.
 */
export const loginAccountRateLimiter = createLimiter({
  limit: 10,
  message: 'Too many failed attempts for this account. Please try again in a few minutes.',
  keyGenerator: (req) => `login:${req.body.email}`,
  skipSuccessfulRequests: true,
});

/**
 * Adding a member by email reveals whether that email has an account, so it is limited per
 * logged-in user: 30 adds per 15 minutes is plenty for real use but makes probing slow.
 * Runs after requireAuth, so req.user is set.
 */
export const addMemberRateLimiter = createLimiter({
  limit: 30,
  message: 'Too many people added in a short time. Please try again in a few minutes.',
  keyGenerator: (req) => req.user.id,
});
