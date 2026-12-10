import { z } from 'zod';
import { MAX_AMOUNT_PAISE } from '../config/constants.js';

const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;

/** True for a 24-character hex MongoDB ObjectId string. */
export const isObjectIdString = (value) =>
  typeof value === 'string' && OBJECT_ID_PATTERN.test(value);

export const objectId = z.string().regex(OBJECT_ID_PATTERN, 'Must be a valid id');

export const amountPaise = z
  .number({ error: 'Amount must be a number (in paise)' })
  .int('Amount must be a whole number of paise')
  .positive('Amount must be greater than zero')
  .max(MAX_AMOUNT_PAISE, 'Amount is too large');

export const paginationQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const groupParams = z.object({ groupId: objectId });
