import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

/**
 * Slows down password guessing on login/register: 20 attempts per 15 minutes per IP.
 * Uses the in-memory store, which is fine for a single server instance.
 */
export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => env.isTest,
  handler: (_req, _res, next) =>
    next(
      new ApiError(
        429,
        'TOO_MANY_REQUESTS',
        'Too many attempts. Please try again in a few minutes.',
      ),
    ),
});
