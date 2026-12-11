'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button, Card, ErrorBanner, Skeleton } from '@/components/ui';
import { api } from '@/lib/api';
import type { Analysis, Strategy } from '@/lib/types';

export default function StrategiesPage() {
  const qc = useQueryClient();
  const router = useRouter();
  const list = useQuery({
    queryKey: ['strategies'],
    queryFn: () => api<Strategy[]>('/strategies'),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api<void>(`/strategies/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['strategies'] }),
  });
  const analyze = useMutation({
    mutationFn: (s: Strategy) =>
      api<Analysis>('/analysis', {
        body: {
          chainId: s.chainId,
          strategyId: s.id,
          strategyName: s.name,
          legs: s.legs.map(({ side, type, strike, lots }) => ({ side, type, strike, lots })),
        },
      }),
    onSuccess: (a) => router.push(`/results/${a.id}`),
  });

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Saved strategies</h1>
      <Card>
        {list.isPending && <Skeleton className="h-32" />}
        <ErrorBanner error={list.error} title="Could not load strategies" />
        <ErrorBanner error={remove.error} title="Could not delete" />
        <ErrorBanner error={analyze.error} title="Could not analyse" />
        {list.data?.length === 0 && (
          <p className="text-sm text-slate-600">
            Nothing saved yet. Open a{' '}
            <Link href="/chains" className="text-indigo-600 hover:underline">
              chain
            </Link>{' '}
            and build one.
          </p>
        )}
        <ul className="divide-y divide-slate-100">
          {list.data?.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <p className="font-medium">{s.name}</p>
                <p className="num mt-0.5 text-xs text-slate-600">
                  {s.legs
                    .map(
                      (l) => `${l.side} ${l.lots}× ${l.strike} ${l.type} @ ${l.premium.toFixed(2)}`,
                    )
                    .join(' · ')}
                </p>
              </div>
              <div className="flex gap-2">
                <Link
                  href={`/chains/${s.chainId}?strategy=${s.id}`}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50"
                >
                  Edit
                </Link>
                <Button
                  loading={analyze.isPending && analyze.variables?.id === s.id}
                  onClick={() => analyze.mutate(s)}
                >
                  Analyse
                </Button>
                <Button
                  variant="danger"
                  loading={remove.isPending && remove.variables === s.id}
                  onClick={() => {
                    if (confirm(`Delete "${s.name}"?`)) remove.mutate(s.id);
                  }}
                >
                  Delete
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
