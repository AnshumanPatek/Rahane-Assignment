'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { UploadChainForm } from '@/components/upload-chain-form';
import { Card, ErrorBanner, Skeleton } from '@/components/ui';
import { api } from '@/lib/api';
import { ist, level } from '@/lib/format';
import type { ChainSummary } from '@/lib/types';

export default function ChainsPage() {
  const chains = useQuery({ queryKey: ['chains'], queryFn: () => api<ChainSummary[]>('/chains') });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Option chains</h1>
        <p className="mt-1 text-sm text-slate-600">
          Upload a chain snapshot, then open it to build a strategy. A sample NIFTY chain is already
          loaded for the demo user (download it from{' '}
          <code className="rounded bg-slate-100 px-1">sample-data/</code> in the repo to try the
          upload).
        </p>
      </div>
      <UploadChainForm />
      <Card title="Your chains">
        {chains.isPending && <Skeleton className="h-32" />}
        <ErrorBanner error={chains.error} title="Could not load chains" />
        {chains.data?.length === 0 && (
          <p className="text-sm text-slate-600">No chains yet. Upload one above.</p>
        )}
        {chains.data && chains.data.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm [&_td]:px-3 [&_th]:px-3">
              <thead className="text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="py-2">Symbol</th>
                  <th>Expiry</th>
                  <th className="text-right">Spot</th>
                  <th className="text-right">Lot</th>
                  <th>Snapshot</th>
                  <th className="text-right">Rows</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {chains.data.map((c) => (
                  <tr key={c.id} className="border-t border-slate-100">
                    <td className="py-2.5 font-medium">{c.symbol}</td>
                    <td>{c.expiry}</td>
                    <td className="num text-right">{level(c.spot)}</td>
                    <td className="num text-right">{c.lotSize}</td>
                    <td>{ist(c.snapshotTime)}</td>
                    <td className="num text-right">{c.rowCount}</td>
                    <td className="text-right">
                      <Link
                        href={`/chains/${c.id}`}
                        className="font-medium text-indigo-600 hover:underline"
                      >
                        Build strategy →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
