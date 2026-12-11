import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE } from '@/lib/session';

const PUBLIC_PAGES = ['/login', '/signup'];

/**
 * Page-level auth redirect (Next 16 "proxy", formerly middleware). It only checks that a
 * session cookie exists; the API verifies the JWT on every request, so a forged cookie
 * gets nothing but 401s.
 */
export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const loggedIn = Boolean(req.cookies.get(SESSION_COOKIE)?.value);
  const isPublic = PUBLIC_PAGES.includes(pathname);

  if (!loggedIn && !isPublic) {
    const url = new URL('/login', req.url);
    if (pathname !== '/') url.searchParams.set('next', pathname + search);
    return NextResponse.redirect(url);
  }
  if (loggedIn && isPublic) return NextResponse.redirect(new URL('/chains', req.url));
  return NextResponse.next();
}

export const config = {
  // Pages only: not API routes, Next internals or static files.
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico|.*\\..*).*)'],
};
