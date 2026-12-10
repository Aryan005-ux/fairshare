import { z } from 'zod';
import { objectId } from './common.js';

const groupName = z
  .string({ error: 'Group name is required' })
  .trim()
  .min(1, 'Group name is required')
  .max(60, 'Group name must be at most 60 characters');

const description = z.string().trim().max(200, 'Description must be at most 200 characters');

export const createGroupSchema = z.object({
  name: groupName,
  description: description.default(''),
});

export const updateGroupSchema = z
  .object({ name: groupName.optional(), description: description.optional() })
  .refine((body) => body.name !== undefined || body.description !== undefined, {
    error: 'Provide at least one field to update',
  });

export const addMemberSchema = z.object({
  email: z
    .string({ error: 'Email is required' })
    .trim()
    .toLowerCase()
    .pipe(z.email('Enter a valid email address')),
});

export const memberParams = z.object({ groupId: objectId, userId: objectId });
