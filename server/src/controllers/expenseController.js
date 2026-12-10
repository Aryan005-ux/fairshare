import * as expenseService from '../services/expenseService.js';
import { sendSuccess } from '../utils/apiResponse.js';

const actorOf = (req) => ({ id: req.user.id, role: req.membership.role });

export async function listExpenses(req, res) {
  const { expenses, meta } = await expenseService.listExpenses(req.group, req.validated.query);
  sendSuccess(res, { expenses }, { meta });
}

export async function createExpense(req, res) {
  const expense = await expenseService.createExpense(req.group, req.user.id, req.validated.body);
  sendSuccess(res, { expense }, { status: 201 });
}

export async function replaceExpense(req, res) {
  const expense = await expenseService.replaceExpense(
    req.group,
    actorOf(req),
    req.validated.params.expenseId,
    req.validated.body,
  );
  sendSuccess(res, { expense });
}

export async function deleteExpense(req, res) {
  await expenseService.deleteExpense(req.group, actorOf(req), req.validated.params.expenseId);
  res.status(204).end();
}
