'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { authRequest } from '@/lib/api';

export function LogoutButton() {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  return (
    <button
      className="rounded-md px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await authRequest('logout').catch(() => undefined);
        qc.clear();
        // Full reload on purpose: the server layout re-reads the (now deleted) session cookie.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.href = '/login';
      }}
    >
      Log out
    </button>
  );
}
