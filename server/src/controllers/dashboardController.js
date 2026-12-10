import { getDashboardSummary } from '../services/dashboardService.js';
import { sendSuccess } from '../utils/apiResponse.js';

export async function getSummary(req, res) {
  const summary = await getDashboardSummary(req.user.id);
  sendSuccess(res, summary);
}
