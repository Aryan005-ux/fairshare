import { Router } from 'express';
import * as authController from '../controllers/authController.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { authRateLimiter, loginAccountRateLimiter } from '../middleware/rateLimiter.js';
import { loginSchema, registerSchema, updateProfileSchema } from '../validators/authValidators.js';

const router = Router();

router.post(
  '/register',
  authRateLimiter,
  validate({ body: registerSchema }),
  authController.register,
);
router.post(
  '/login',
  authRateLimiter,
  validate({ body: loginSchema }),
  loginAccountRateLimiter,
  authController.login,
);
router.post('/logout', authController.logout);
router.get('/me', requireAuth, authController.getMe);
router.patch('/me', requireAuth, validate({ body: updateProfileSchema }), authController.updateMe);

export default router;
