import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AUTH_COOKIE_NAME } from '../config/constants.js';

/**
 * The JWT lives in an httpOnly cookie rather than localStorage, so JavaScript on the page
 * (including any injected script) cannot read it.
 *
 * SameSite=Lax plus a JSON-only API protects against CSRF: browsers don't send the cookie
 * on cross-site POSTs, and a cross-site HTML form can't send an application/json body.
 */
function baseCookieOptions() {
  return {
    httpOnly: true,
    secure: env.isProduction, // HTTPS-only in production; plain http on localhost
    sameSite: 'lax',
    path: '/',
  };
}

export function setAuthCookie(res, token) {
  // The cookie expires at the same moment as the token inside it.
  const { exp } = jwt.decode(token);
  res.cookie(AUTH_COOKIE_NAME, token, { ...baseCookieOptions(), expires: new Date(exp * 1000) });
}

export function clearAuthCookie(res) {
  res.clearCookie(AUTH_COOKIE_NAME, baseCookieOptions());
}
