import { z } from 'zod';
import { rupeesToPaise } from './money.js';

/**
 * Client-side form schemas. They mirror the server's rules for instant feedback;
 * the server still validates everything.
 */

export const emailField = z
  .string()
  .trim()
  .min(1, 'Email is required')
  .pipe(z.email('Enter a valid email address'));

export const nameField = z
  .string()
  .trim()
  .min(2, 'Name must be at least 2 characters')
  .max(50, 'Name must be at most 50 characters');

export const loginSchema = z.object({
  email: emailField,
  password: z.string().min(1, 'Password is required'),
});

export const UPI_ID_PATTERN = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/;

/** Optional UPI ID: empty, or like name@bank (same rule as the server). */
export const upiIdField = z
  .string()
  .trim()
  .refine(
    (value) => value === '' || UPI_ID_PATTERN.test(value),
    'Enter a valid UPI ID, like name@okhdfc',
  );

export const registerSchema = z.object({
  name: nameField,
  email: emailField,
  upiId: upiIdField,
  password: z
    .string()
    .min(8, 'Use at least 8 characters')
    .refine((p) => new TextEncoder().encode(p).length <= 72, 'Password is too long'),
});

export const profileSchema = z.object({
  name: nameField,
  upiId: upiIdField,
});

export const groupSchema = z.object({
  name: z.string().trim().min(1, 'Give the group a name').max(60, 'At most 60 characters'),
  description: z.string().trim().max(200, 'At most 200 characters'),
});

/** A rupee amount typed by the user: positive, at most 2 decimals, at most ₹1 crore. */
export const rupeeAmountField = z
  .string()
  .trim()
  .min(1, 'Enter an amount')
  .refine((value) => rupeesToPaise(value) !== null, 'Use a number like 250 or 99.50')
  .refine((value) => rupeesToPaise(value) > 0, 'Amount must be more than zero')
  .refine((value) => rupeesToPaise(value) <= 1_000_000_000, 'Amount is too large');
