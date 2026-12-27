import type { NextFunction, Request, Response } from 'express';
import { authService, type SessionUser } from '../services/authService.js';

export interface AuthenticatedRequest extends Request {
  user?: SessionUser;
  authToken?: string;
}

const SESSION_COOKIE_NAME = 'escrowai_session';
const CSRF_COOKIE_NAME = 'escrowai_csrf';
const CSRF_HEADER_NAME = 'x-csrf-token';

// State-changing methods that require CSRF validation.
const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  return header.split(';').reduce<Record<string, string>>((acc, cookie) => {
    const [name, ...rest] = cookie.trim().split('=');
    if (name) acc[name] = rest.join('=');
    return acc;
  }, {});
}

export function extractSessionToken(req: Request): string | undefined {
  // Session credentials are carried exclusively in the HttpOnly escrowai_session cookie.
  // Legacy Bearer-token authentication has been removed.
  const cookies = parseCookies(req);
  return cookies[SESSION_COOKIE_NAME];
}

export function extractCsrfToken(req: Request): string | undefined {
  return req.headers[CSRF_HEADER_NAME.toLowerCase()] as string | undefined;
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const token = extractSessionToken(req);
  const user = authService.getSession(token);
  if (!user) {
    return res.status(401).json({
      ok: false,
      error: 'Authentication required',
    });
  }
  req.user = user;
  req.authToken = token;
  return next();
}

/**
 * CSRF protection for all state-changing requests.
 * Validates the X-CSRF-Token header against the escrowai_csrf cookie.
 * All authenticated requests now use cookie-based sessions, so CSRF is always enforced.
 */
export function requireCsrf(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  // Only enforce CSRF for state-changing methods.
  if (!STATE_CHANGING_METHODS.has(req.method)) {
    return next();
  }

  const csrfCookie = parseCookies(req)[CSRF_COOKIE_NAME];
  const csrfHeader = extractCsrfToken(req);

  if (!csrfCookie || !csrfHeader || csrfCookie !== csrfHeader) {
    return res.status(403).json({
      ok: false,
      error: 'CSRF token mismatch',
    });
  }

  return next();
}

export {
  SESSION_COOKIE_NAME,
  CSRF_COOKIE_NAME,
  CSRF_HEADER_NAME,
};
