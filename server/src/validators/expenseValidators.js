import { z } from 'zod';
import {
  EXPENSE_CATEGORIES,
  MAX_AMOUNT_PAISE,
  MAX_BILL_ITEMS,
  MAX_GROUP_MEMBERS,
  MAX_ITEM_NAME_LENGTH,
  SPLIT_TYPES,
} from '../config/constants.js';
import { amountPaise, calendarDate, objectId, paginationQuery } from './common.js';

/**
 * Shape checks only. Business rules (splits add up, participants are members, ...)
 * live in the services, so they are enforced the same way for every caller.
 */
const billItem = z.object({
  name: z
    .string({ error: 'Every item needs a name' })
    .trim()
    .min(1, 'Every item needs a name')
    .max(MAX_ITEM_NAME_LENGTH, `Item names must be at most ${MAX_ITEM_NAME_LENGTH} characters`),
  amountPaise,
  sharedBy: z
    .array(objectId, { error: 'Choose who shared each item' })
    .min(1, 'Choose who shared each item')
    .max(MAX_GROUP_MEMBERS),
});

const extraPaise = z
  .number({ error: 'Must be a number (in paise)' })
  .int('Must be a whole number of paise')
  .min(0, 'Cannot be negative')
  .max(MAX_AMOUNT_PAISE, 'Amount is too large')
  .default(0);

export const expenseBodySchema = z
  .object({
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
      .max(MAX_GROUP_MEMBERS)
      .optional(),
    // Itemised bills only: the people come from each item's sharedBy instead of participants.
    items: z
      .array(billItem, { error: 'Items must be a list' })
      .min(1, 'Add at least one item from the bill')
      .max(MAX_BILL_ITEMS, `A bill can have at most ${MAX_BILL_ITEMS} items`)
      .optional(),
    taxPaise: extraPaise,
    servicePaise: extraPaise,
    category: z.enum(EXPENSE_CATEGORIES).default('other'),
    date: calendarDate.optional(),
  })
  .superRefine((body, ctx) => {
    if (body.splitType === 'itemized' && !body.items) {
      ctx.addIssue({ code: 'custom', path: ['items'], message: 'Add the items on the bill' });
    }
    if (body.splitType !== 'itemized' && !body.participants) {
      ctx.addIssue({
        code: 'custom',
        path: ['participants'],
        message: 'Participants are required',
      });
    }
  });

export const listExpensesQuery = paginationQuery.extend({
  category: z.enum(EXPENSE_CATEGORIES).optional(),
});

export const expenseParams = z.object({ groupId: objectId, expenseId: objectId });
