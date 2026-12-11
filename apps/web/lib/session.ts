/**
 * Server-only helpers for the BFF (backend-for-frontend) layer.
 *
 * The browser never sees the JWT: the login route stores it in an httpOnly cookie and
 * /api/proxy/* attaches it as a Bearer token when forwarding to the NestJS API. This
 * protects the token from XSS and means the browser only ever talks to this origin
 * (no CORS, and the API URL is a runtime server env, not baked into the JS bundle).
 */
export const SESSION_COOKIE = 'ol_session';
export const SESSION_MAX_AGE = 60 * 60 * 24; // 1 day, same as the JWT

export function apiUrl(path: string): string {
  const base = (process.env.API_URL ?? 'http://localhost:4000').replace(/\/$/, '');
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production' && process.env.COOKIE_SECURE !== 'false',
  path: '/',
  maxAge: SESSION_MAX_AGE,
};
