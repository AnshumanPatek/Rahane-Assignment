import type { ApiErrorBody } from './types';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function parse<T>(res: Response): Promise<T> {
  if (res.status === 204) return undefined as T;
  const body = (await res.json().catch(() => ({}))) as unknown;
  if (!res.ok) {
    const err = body as ApiErrorBody;
    if (
      res.status === 401 &&
      typeof window !== 'undefined' &&
      !location.pathname.startsWith('/login')
    ) {
      // Session expired: the proxy already cleared the cookie. Full reload to /login.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      location.href = `/login?next=${encodeURIComponent(location.pathname)}`;
    }
    throw new ApiError(res.status, err.message ?? `Request failed (${res.status})`, err.details);
  }
  return body as T;
}

/** Calls the NestJS API through the Next.js proxy (which adds the JWT from the cookie). */
export async function api<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const isForm = init?.body instanceof FormData;
  const res = await fetch(`/api/proxy${path}`, {
    method: init?.method ?? (init?.body ? 'POST' : 'GET'),
    headers: init?.body && !isForm ? { 'content-type': 'application/json' } : undefined,
    body: isForm ? (init.body as FormData) : init?.body ? JSON.stringify(init.body) : undefined,
  });
  return parse<T>(res);
}

/** Login / signup / logout go to the BFF auth routes, which manage the session cookie. */
export async function authRequest<T>(
  path: 'login' | 'signup' | 'logout',
  body?: unknown,
): Promise<T> {
  const res = await fetch(`/api/auth/${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  return parse<T>(res);
}
