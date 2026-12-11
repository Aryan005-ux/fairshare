import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

const FIFTEEN_MINUTES = 15 * 60 * 1000;

/** In-memory limiter (fine for a single server instance) that answers in our error format. */
function createLimiter({ limit, message, keyGenerator }) {
  return rateLimit({
    windowMs: FIFTEEN_MINUTES,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: () => env.isTest,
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
 * Adding a member by email reveals whether that email has an account, so it is limited per
 * logged-in user: 30 adds per 15 minutes is plenty for real use but makes probing slow.
 * Runs after requireAuth, so req.user is set.
 */
export const addMemberRateLimiter = createLimiter({
  limit: 30,
  message: 'Too many people added in a short time. Please try again in a few minutes.',
  keyGenerator: (req) => req.user.id,
});
