import { z } from 'zod';
import { amountPaise, objectId } from './common.js';

export const settlementBodySchema = z
  .object({
    from: objectId,
    to: objectId,
    amountPaise,
    note: z.string().trim().max(120, 'Note must be at most 120 characters').default(''),
    date: z.coerce.date({ error: 'Enter a valid date' }).optional(),
  })
  .refine((body) => body.from !== body.to, {
    error: 'Payer and receiver must be different people',
    path: ['to'],
  });

export const settlementParams = z.object({ groupId: objectId, settlementId: objectId });
