import { z } from 'zod';
import { amountPaise, calendarDate, objectId } from './common.js';
import { SETTLEMENT_STATUS } from '../config/constants.js';

export const settlementBodySchema = z
  .object({
    from: objectId,
    to: objectId,
    amountPaise,
    note: z.string().trim().max(120, 'Note must be at most 120 characters').default(''),
    date: calendarDate.optional(),
  })
  .refine((body) => body.from !== body.to, {
    error: 'Payer and receiver must be different people',
    path: ['to'],
  });

export const settlementParams = z.object({ groupId: objectId, settlementId: objectId });

// The receiver's answer to a pending payment.
export const settlementResponseSchema = z.object({
  status: z.enum([SETTLEMENT_STATUS.CONFIRMED, SETTLEMENT_STATUS.REJECTED], {
    error: 'Status must be confirmed or rejected',
  }),
});
