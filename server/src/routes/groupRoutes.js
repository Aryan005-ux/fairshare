import { Router } from 'express';
import * as groupController from '../controllers/groupController.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { loadGroupMembership, requireGroupOwner } from '../middleware/groupAccess.js';
import { addMemberRateLimiter } from '../middleware/rateLimiter.js';
import {
  addMemberSchema,
  createGroupSchema,
  memberParams,
  updateGroupSchema,
} from '../validators/groupValidators.js';
import expenseRoutes from './expenseRoutes.js';
import settlementRoutes from './settlementRoutes.js';

const router = Router();

router.use(requireAuth);

router.get('/', groupController.listGroups);
router.post('/', validate({ body: createGroupSchema }), groupController.createGroup);

// Everything below acts on one group: load it and check membership once, up front.
router.use('/:groupId', loadGroupMembership);

router.get('/:groupId', groupController.getGroup);
router.patch(
  '/:groupId',
  requireGroupOwner,
  validate({ body: updateGroupSchema }),
  groupController.updateGroup,
);
router.delete('/:groupId', requireGroupOwner, groupController.deleteGroup);

router.post(
  '/:groupId/members',
  requireGroupOwner,
  addMemberRateLimiter,
  validate({ body: addMemberSchema }),
  groupController.addMember,
);
// Not owner-only: members may remove themselves (leave). The service enforces who can remove whom.
router.delete(
  '/:groupId/members/:userId',
  validate({ params: memberParams }),
  groupController.removeMember,
);

router.get('/:groupId/balances', groupController.getBalances);

router.use('/:groupId/expenses', expenseRoutes);
router.use('/:groupId/settlements', settlementRoutes);

export default router;
