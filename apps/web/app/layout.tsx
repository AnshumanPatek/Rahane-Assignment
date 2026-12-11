import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { LogoutButton } from '@/components/logout-button';
import { SESSION_COOKIE } from '@/lib/session';
import './globals.css';
import { Providers } from './providers';

export const metadata: Metadata = {
  title: 'OptionLens: options strategy analyser',
  description: 'Build multi-leg option strategies and see payoff, risk and Greeks.',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const loggedIn = (await cookies()).has(SESSION_COOKIE);
  return (
    <html lang="en">
      <body>
        <Providers>
          <header className="border-b border-slate-200 bg-white">
            <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4">
              <Link
                href={loggedIn ? '/chains' : '/login'}
                className="flex items-center gap-2 font-semibold"
              >
                <span className="grid h-7 w-7 place-items-center rounded-md bg-indigo-600 text-xs text-white">
                  OL
                </span>
                OptionLens
              </Link>
              {loggedIn && (
                <nav className="flex items-center gap-1 text-sm">
                  <Link
                    href="/chains"
                    className="rounded-md px-3 py-1.5 text-slate-700 hover:bg-slate-100"
                  >
                    Option chains
                  </Link>
                  <Link
                    href="/strategies"
                    className="rounded-md px-3 py-1.5 text-slate-700 hover:bg-slate-100"
                  >
                    Saved strategies
                  </Link>
                  <LogoutButton />
                </nav>
              )}
            </div>
          </header>
          <main className="mx-auto max-w-7xl px-4 py-6">{children}</main>
          <footer className="mx-auto max-w-7xl px-4 pb-8 text-xs text-slate-500">
            Educational tool. Prices are theoretical (Black–Scholes); nothing here is investment
            advice.
          </footer>
        </Providers>
      </body>
    </html>
  );
}
