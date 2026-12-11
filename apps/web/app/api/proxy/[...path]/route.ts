import { NextResponse, type NextRequest } from 'next/server';
import { apiUrl, SESSION_COOKIE } from '@/lib/session';

/**
 * Forwards /api/proxy/<path> to the NestJS API with the session JWT as a Bearer token.
 * Bodies (JSON or multipart CSV uploads) are passed through unchanged.
 */
async function forward(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  if (!token) {
    return NextResponse.json({ statusCode: 401, message: 'Please log in' }, { status: 401 });
  }

  const target = apiUrl(`/${path.map(encodeURIComponent).join('/')}${req.nextUrl.search}`);
  const headers = new Headers({ authorization: `Bearer ${token}` });
  const contentType = req.headers.get('content-type');
  if (contentType) headers.set('content-type', contentType);
  headers.set('x-forwarded-for', req.headers.get('x-forwarded-for') ?? '');

  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method: req.method,
      headers,
      body: req.method === 'GET' || req.method === 'HEAD' ? undefined : await req.arrayBuffer(),
      cache: 'no-store',
    });
  } catch {
    return NextResponse.json(
      { statusCode: 502, message: 'The API is not reachable. Is it running?' },
      { status: 502 },
    );
  }

  const res = new NextResponse(upstream.status === 204 ? null : upstream.body, {
    status: upstream.status,
    headers: { 'content-type': upstream.headers.get('content-type') ?? 'application/json' },
  });
  // An expired or invalid token: clear it so the next navigation goes to /login.
  if (upstream.status === 401) res.cookies.delete(SESSION_COOKIE);
  return res;
}

export { forward as GET, forward as POST, forward as PUT, forward as DELETE };
