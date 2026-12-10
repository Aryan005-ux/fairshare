import { z } from 'zod';
import { EXPENSE_CATEGORIES, MAX_GROUP_MEMBERS, SPLIT_TYPES } from '../config/constants.js';
import { amountPaise, objectId, paginationQuery } from './common.js';

/**
 * Shape checks only. Business rules (splits add up, participants are members, ...)
 * live in the services, so they are enforced the same way for every caller.
 */
export const expenseBodySchema = z.object({
  description: z
    .string({ error: 'Description is required' })
    .trim()
    .min(1, 'Description is required')
    .max(100, 'Description must be at most 100 characters'),
  amountPaise,
  paidBy: objectId,
  splitType: z.enum(SPLIT_TYPES, `Split type must be one of: ${SPLIT_TYPES.join(', ')}`),
  participants: z
    .array(
      z.object({
        user: objectId,
        // paise (exact), basis points (percentage) or share count (shares); unused for equal
        value: z.number().optional(),
      }),
      { error: 'Participants are required' },
    )
    .min(1, 'Choose at least one participant')
    .max(MAX_GROUP_MEMBERS),
  category: z.enum(EXPENSE_CATEGORIES).default('other'),
  date: z.coerce.date({ error: 'Enter a valid date' }).optional(),
});

export const listExpensesQuery = paginationQuery.extend({
  category: z.enum(EXPENSE_CATEGORIES).optional(),
});

export const expenseParams = z.object({ groupId: objectId, expenseId: objectId });
