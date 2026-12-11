import { describe, it, expect, beforeAll, afterEach, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { useTestDB } from '../helpers/db.js';
import { Settlement } from '../../src/models/Settlement.js';
import '../../src/models/User.js';
import { respondToSettlement } from '../../src/services/settlementService.js';

useTestDB({ beforeAll, afterEach, afterAll });

// Code0 found (CODE0_LOG.md, Activity 3) that calling the service directly, around the route's
// validator, could store any status. These calls skip the HTTP layer on purpose.
describe('respondToSettlement called directly', () => {
  const id = () => new mongoose.Types.ObjectId();

  it.each(['bogus', 'pending', undefined])(
    'refuses status %s and leaves the payment pending',
    async (status) => {
      const [group, from, to] = [id(), id(), id()];
      const settlement = await Settlement.create({
        group,
        from,
        to,
        amountPaise: 100,
        createdBy: from,
        status: 'pending',
      });

      await expect(respondToSettlement({ _id: group }, to, settlement._id, status)).rejects.toThrow(
        'A payment can only be confirmed or rejected',
      );
      expect((await Settlement.findById(settlement._id).lean()).status).toBe('pending');
    },
  );
});
