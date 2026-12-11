import { NextResponse, type NextRequest } from 'next/server';
import { apiUrl, SESSION_COOKIE, sessionCookieOptions } from './session';

/** Shared body of the login and signup route handlers. */
export async function forwardAuth(req: NextRequest, path: '/auth/login' | '/auth/signup') {
  let upstream: Response;
  try {
    upstream = await fetch(apiUrl(path), {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        // Pass the client IP so the API's rate limiter counts real users, not this server.
        'x-forwarded-for': req.headers.get('x-forwarded-for') ?? '',
      },
      body: await req.text(),
      cache: 'no-store',
    });
  } catch {
    return NextResponse.json({ message: 'The API is not reachable' }, { status: 502 });
  }

  const body = (await upstream.json().catch(() => ({}))) as {
    accessToken?: string;
    user?: unknown;
  };
  if (!upstream.ok || !body.accessToken) {
    return NextResponse.json(body, { status: upstream.status });
  }
  const res = NextResponse.json({ user: body.user });
  res.cookies.set(SESSION_COOKIE, body.accessToken, sessionCookieOptions);
  return res;
}
