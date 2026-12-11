import { z } from 'zod';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, UPI_ID_PATTERN } from '../config/constants.js';

const email = z
  .string({ error: 'Email is required' })
  .trim()
  .toLowerCase()
  .max(254, 'Email is too long')
  .pipe(z.email('Enter a valid email address'));

const name = z
  .string({ error: 'Name is required' })
  .trim()
  .min(2, 'Name must be at least 2 characters')
  .max(50, 'Name must be at most 50 characters');

const upiIdMessage = 'Enter a valid UPI ID, like name@bank';

export const registerSchema = z.object({
  name,
  email,
  // Optional at sign-up; an empty value means "not now".
  upiId: z
    .string()
    .trim()
    .transform((value) => value || undefined)
    .refine((value) => value === undefined || UPI_ID_PATTERN.test(value), {
      error: upiIdMessage,
    })
    .optional(),
  password: z
    .string({ error: 'Password is required' })
    .min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters`)
    // bcrypt ignores everything after 72 bytes; multi-byte characters count more than once.
    .refine(
      (password) => Buffer.byteLength(password, 'utf8') <= PASSWORD_MAX_LENGTH,
      `Password must be at most ${PASSWORD_MAX_LENGTH} bytes`,
    ),
});

export const loginSchema = z.object({
  email,
  password: z.string({ error: 'Password is required' }).min(1, 'Password is required'),
});

export const updateProfileSchema = z
  .object({
    name: name.optional(),
    // Empty string or null clears the UPI ID.
    upiId: z
      .string()
      .trim()
      .nullable()
      .transform((value) => value || null)
      .refine((value) => value === null || UPI_ID_PATTERN.test(value), {
        error: upiIdMessage,
      })
      .optional(),
  })
  .refine((body) => body.name !== undefined || body.upiId !== undefined, {
    error: 'Provide at least one field to update',
  });
