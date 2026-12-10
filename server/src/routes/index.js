import { Router } from 'express';
import { isDBConnected } from '../config/db.js';
import { sendSuccess } from '../utils/apiResponse.js';
import authRoutes from './authRoutes.js';
import groupRoutes from './groupRoutes.js';
import dashboardRoutes from './dashboardRoutes.js';

const router = Router();

// Used by the deployment platform and by us to confirm the API and database are up.
router.get('/health', (_req, res) => {
  sendSuccess(res, {
    status: 'ok',
    database: isDBConnected() ? 'connected' : 'disconnected',
    uptimeSeconds: Math.round(process.uptime()),
  });
});

router.use('/auth', authRoutes);
router.use('/groups', groupRoutes);
router.use('/dashboard', dashboardRoutes);

export default router;
