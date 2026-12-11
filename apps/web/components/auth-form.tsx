'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { authRequest } from '@/lib/api';
import { Button, Card, ErrorBanner, Field, inputCls } from './ui';

export function AuthForm({ mode }: { mode: 'login' | 'signup' }) {
  const params = useSearchParams();
  const [email, setEmail] = useState(mode === 'login' ? 'demo@optionlens.dev' : '');
  const [password, setPassword] = useState(mode === 'login' ? 'Demo@12345' : '');
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await authRequest(mode, { email, password });
      const next = params.get('next');
      // Only follow same-site relative paths (no open redirect).
      window.location.href =
        next && next.startsWith('/') && !next.startsWith('//') ? next : '/chains';
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto mt-10 max-w-sm">
      <Card title={mode === 'login' ? 'Log in to OptionLens' : 'Create an account'}>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Email">
            <input
              className={inputCls}
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          <Field
            label="Password"
            hint={
              mode === 'signup' ? 'At least 8 characters, with a letter and a number.' : undefined
            }
          >
            <input
              className={inputCls}
              type="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              required
              minLength={mode === 'signup' ? 8 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          <ErrorBanner
            error={error}
            title={mode === 'login' ? 'Could not log in' : 'Could not sign up'}
          />
          <Button type="submit" loading={busy} className="w-full">
            {mode === 'login' ? 'Log in' : 'Sign up'}
          </Button>
        </form>
        {mode === 'login' ? (
          <p className="mt-4 text-sm text-slate-600">
            The demo login is filled in for you. No account?{' '}
            <Link href="/signup" className="font-medium text-indigo-600 hover:underline">
              Sign up
            </Link>
          </p>
        ) : (
          <p className="mt-4 text-sm text-slate-600">
            Already have an account?{' '}
            <Link href="/login" className="font-medium text-indigo-600 hover:underline">
              Log in
            </Link>
          </p>
        )}
      </Card>
    </div>
  );
}
