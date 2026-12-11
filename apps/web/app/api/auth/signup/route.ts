import type { NextRequest } from 'next/server';
import { forwardAuth } from '@/lib/auth-route';

export async function POST(req: NextRequest) {
  return forwardAuth(req, '/auth/signup');
}
