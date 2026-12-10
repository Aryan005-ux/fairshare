import * as settlementService from '../services/settlementService.js';
import { sendSuccess } from '../utils/apiResponse.js';

export async function listSettlements(req, res) {
  const { settlements, meta } = await settlementService.listSettlements(
    req.group,
    req.validated.query,
  );
  sendSuccess(res, { settlements }, { meta });
}

export async function createSettlement(req, res) {
  const settlement = await settlementService.createSettlement(
    req.group,
    req.user.id,
    req.validated.body,
  );
  sendSuccess(res, { settlement }, { status: 201 });
}

export async function deleteSettlement(req, res) {
  const actor = { id: req.user.id, role: req.membership.role };
  await settlementService.deleteSettlement(req.group, actor, req.validated.params.settlementId);
  res.status(204).end();
}
