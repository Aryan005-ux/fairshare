import { Router } from 'express';
import * as expenseController from '../controllers/expenseController.js';
import { validate } from '../middleware/validate.js';
import {
  expenseBodySchema,
  expenseParams,
  listExpensesQuery,
} from '../validators/expenseValidators.js';

// Mounted at /api/groups/:groupId/expenses, after auth and membership checks.
const router = Router({ mergeParams: true });

router.get('/', validate({ query: listExpensesQuery }), expenseController.listExpenses);
router.post('/', validate({ body: expenseBodySchema }), expenseController.createExpense);
router.put(
  '/:expenseId',
  validate({ params: expenseParams, body: expenseBodySchema }),
  expenseController.replaceExpense,
);
router.delete('/:expenseId', validate({ params: expenseParams }), expenseController.deleteExpense);

export default router;
