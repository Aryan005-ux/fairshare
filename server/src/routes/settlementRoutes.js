import { Router } from 'express';
import * as settlementController from '../controllers/settlementController.js';
import { validate } from '../middleware/validate.js';
import { paginationQuery } from '../validators/common.js';
import { settlementBodySchema, settlementParams } from '../validators/settlementValidators.js';

// Mounted at /api/groups/:groupId/settlements, after auth and membership checks.
const router = Router({ mergeParams: true });

router.get('/', validate({ query: paginationQuery }), settlementController.listSettlements);
router.post('/', validate({ body: settlementBodySchema }), settlementController.createSettlement);
router.delete(
  '/:settlementId',
  validate({ params: settlementParams }),
  settlementController.deleteSettlement,
);

export default router;
