import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AUTH_COOKIE_NAME } from '../config/constants.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';

/**
 * Requires a valid session cookie and attaches the user to `req.user`.
 * The user is re-loaded on every request so a deleted account loses access immediately.
 * (Express 5 forwards errors thrown in async middleware to the error handler.)
 */
export async function requireAuth(req, _res, next) {
  const token = req.cookies?.[AUTH_COOKIE_NAME];
  if (!token) throw ApiError.unauthorized();

  let payload;
  try {
    // Pinning the algorithm prevents "alg: none" and algorithm-confusion attacks.
    payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    throw ApiError.unauthorized('Your session has expired. Please log in again.');
  }

  const user = await User.findById(payload.sub).lean();
  if (!user) throw ApiError.unauthorized('Your session is no longer valid. Please log in again.');

  req.user = { id: String(user._id), name: user.name, email: user.email };
  next();
}
