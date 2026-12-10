import * as authService from '../services/authService.js';
import { setAuthCookie, clearAuthCookie } from '../utils/authCookie.js';
import { sendSuccess } from '../utils/apiResponse.js';

/** Controllers only translate HTTP ⇄ service calls; all rules live in the services. */

export async function register(req, res) {
  const user = await authService.registerUser(req.validated.body);
  setAuthCookie(res, authService.signToken(user._id));
  sendSuccess(res, { user }, { status: 201 });
}

export async function login(req, res) {
  const user = await authService.authenticateUser(req.validated.body);
  setAuthCookie(res, authService.signToken(user._id));
  sendSuccess(res, { user });
}

export function logout(_req, res) {
  clearAuthCookie(res);
  res.status(204).end();
}

export async function getMe(req, res) {
  const user = await authService.getUserById(req.user.id);
  sendSuccess(res, { user });
}

export async function updateMe(req, res) {
  const user = await authService.updateProfile(req.user.id, req.validated.body);
  sendSuccess(res, { user });
}
