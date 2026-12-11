import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';

// Cost factor 10 is the commonly recommended minimum; tests use 4 to stay fast.
// (Kept here rather than in config/constants.js so that file stays free of environment
// config and pure modules like the split calculator can be imported anywhere.)
const BCRYPT_ROUNDS = env.isTest ? 4 : 10;

// Compared against when the email doesn't exist, so "unknown email" and "wrong password"
// take the same time and an attacker can't use response time to discover registered emails.
const DUMMY_PASSWORD_HASH = bcrypt.hashSync('dummy-password-for-timing', BCRYPT_ROUNDS);

export function signToken(userId) {
  return jwt.sign({ sub: String(userId) }, env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: env.JWT_EXPIRES_IN,
  });
}

export async function registerUser({ name, email, password, upiId }) {
  // Friendly early check; the unique index still catches two simultaneous sign-ups.
  if (await User.exists({ email })) {
    throw ApiError.conflict('An account with this email already exists');
  }
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  return User.create({ name, email, passwordHash, ...(upiId && { upiId }) });
}

export async function authenticateUser({ email, password }) {
  const user = await User.findOne({ email }).select('+passwordHash');
  const passwordMatches = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_PASSWORD_HASH);

  // One message for both cases, so the response doesn't reveal which emails are registered.
  if (!user || !passwordMatches) throw ApiError.unauthorized('Invalid email or password');
  return user;
}

export async function getUserById(userId) {
  const user = await User.findById(userId);
  if (!user) throw ApiError.notFound('User not found');
  return user;
}

export async function updateProfile(userId, updates) {
  const user = await getUserById(userId);
  Object.assign(user, updates);
  return user.save();
}
