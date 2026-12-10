import { Router } from 'express';
import { isDBConnected } from '../config/db.js';
import { sendSuccess } from '../utils/apiResponse.js';

const router = Router();

// Used by the deployment platform and by us to confirm the API and database are up.
router.get('/health', (_req, res) => {
  sendSuccess(res, {
    status: 'ok',
    database: isDBConnected() ? 'connected' : 'disconnected',
    uptimeSeconds: Math.round(process.uptime()),
  });
});

// Feature routers (auth, groups, expenses, ...) are mounted here in Phase 4.

export default router;
