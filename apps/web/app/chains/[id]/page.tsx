'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo } from 'react';
import { Button, Card, ErrorBanner, Field, inputCls, Notice, Skeleton } from '@/components/ui';
import { api } from '@/lib/api';
import { ist, level, rupees } from '@/lib/format';
import { buildPreset, PRESETS } from '@/lib/presets';
import type { Analysis, Chain, ChainRow, LegInput, OptionType, Side, Strategy } from '@/lib/types';
import { MAX_LEGS, useBuilder } from '@/store/builder';

export default function BuilderPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <Builder />
    </Suspense>
  );
}

function Builder() {
  const { id: chainId } = useParams<{ id: string }>();
  const search = useSearchParams();
  const strategyParam = search.get('strategy');
  const router = useRouter();
  const qc = useQueryClient();
  const b = useBuilder();

  const chain = useQuery({
    queryKey: ['chain', chainId],
    queryFn: () => api<Chain>(`/chains/${chainId}`),
  });
  const saved = useQuery({
    queryKey: ['strategy', strategyParam],
    queryFn: () => api<Strategy>(`/strategies/${strategyParam}`),
    enabled: Boolean(strategyParam),
  });

  // Open this chain in the builder, or load the saved strategy named in the URL.
  const { open, load } = b;
  useEffect(() => {
    if (saved.data && saved.data.chainId === chainId) {
      load({
        chainId,
        strategyId: saved.data.id,
        name: saved.data.name,
        legs: saved.data.legs.map(({ side, type, strike, lots }) => ({ side, type, strike, lots })),
      });
    } else if (!strategyParam) {
      open(chainId);
    }
  }, [chainId, strategyParam, saved.data, open, load]);

  const rowsByKey = useMemo(() => {
    const m = new Map<string, ChainRow>();
    chain.data?.rows.forEach((r) => m.set(`${r.strike}|${r.type}`, r));
    return m;
  }, [chain.data]);
  const strikes = useMemo(
    () => [...new Set(chain.data?.rows.map((r) => r.strike) ?? [])].sort((a, b) => a - b),
    [chain.data],
  );
  const atm = useMemo(() => {
    if (!chain.data || strikes.length === 0) return null;
    const spot = chain.data.spot;
    return strikes.reduce((best, k) => (Math.abs(k - spot) < Math.abs(best - spot) ? k : best));
  }, [chain.data, strikes]);

  const legsValid =
    b.legs.length > 0 && b.legs.every((l) => rowsByKey.has(`${l.strike}|${l.type}`) && l.lots >= 1);

  const save = useMutation({
    mutationFn: () => {
      const body = { name: b.name.trim() || 'Untitled strategy', chainId, legs: b.legs };
      return b.strategyId
        ? api<Strategy>(`/strategies/${b.strategyId}`, { method: 'PUT', body })
        : api<Strategy>('/strategies', { body });
    },
    onSuccess: async (s) => {
      b.load({ chainId, strategyId: s.id, name: s.name, legs: b.legs });
      await qc.invalidateQueries({ queryKey: ['strategies'] });
    },
  });

  const analyze = useMutation({
    mutationFn: () =>
      api<Analysis>('/analysis', {
        body: {
          chainId,
          legs: b.legs,
          strategyId: b.strategyId ?? undefined,
          strategyName: b.name.trim() || undefined,
        },
      }),
    onSuccess: (a) => router.push(`/results/${a.id}`),
  });

  if (chain.isPending) return <Skeleton className="h-96" />;
  if (chain.error) return <ErrorBanner error={chain.error} title="Could not load the chain" />;
  const c = chain.data;

  const addLeg = (side: Side, type: OptionType, strike: number) =>
    b.addLeg({ side, type, strike, lots: 1 });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href="/chains" className="text-sm text-indigo-600 hover:underline">
            ← Chains
          </Link>
          <h1 className="mt-1 text-2xl font-semibold">
            {c.symbol} {c.expiry}{' '}
            <span className="font-normal text-slate-500">strategy builder</span>
          </h1>
          <p className="num mt-1 text-sm text-slate-600">
            Spot {level(c.spot)} · lot size {c.lotSize} · snapshot {ist(c.snapshotTime)} · expires{' '}
            {c.expiry} 15:30 IST
          </p>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
        <Card title="Option chain" className="min-w-0">
          <p className="mb-2 text-xs text-slate-500">
            Click <b>B</b> to buy or <b>S</b> to sell a contract. Legs are priced at the LTP. The
            strike nearest spot is highlighted.
          </p>
          <div className="max-h-[640px] overflow-auto rounded-lg border border-slate-200">
            <table className="num w-full text-right text-xs">
              <thead className="sticky top-0 z-10 bg-slate-100 text-slate-600">
                <tr>
                  <th className="px-2 py-2" colSpan={5}>
                    CALLS (CE)
                  </th>
                  <th className="bg-slate-200 px-2 py-2 text-center">Strike</th>
                  <th className="px-2 py-2 text-left" colSpan={5}>
                    PUTS (PE)
                  </th>
                </tr>
                <tr className="text-[11px]">
                  <th className="px-2 py-1">OI</th>
                  <th className="px-2">Bid</th>
                  <th className="px-2">Ask</th>
                  <th className="px-2">LTP</th>
                  <th />
                  <th className="bg-slate-200" />
                  <th />
                  <th className="px-2">LTP</th>
                  <th className="px-2">Bid</th>
                  <th className="px-2">Ask</th>
                  <th className="px-2">OI</th>
                </tr>
              </thead>
              <tbody>
                {strikes.map((k) => {
                  const ce = rowsByKey.get(`${k}|CE`);
                  const pe = rowsByKey.get(`${k}|PE`);
                  const isAtm = k === atm;
                  return (
                    <tr
                      key={k}
                      className={`border-t border-slate-100 ${isAtm ? 'bg-indigo-50' : 'hover:bg-slate-50'}`}
                    >
                      <td className="px-2 py-1 text-slate-500">
                        {ce ? ce.oi.toLocaleString('en-IN') : ''}
                      </td>
                      <td className="px-2">{ce?.bid.toFixed(2)}</td>
                      <td className="px-2">{ce?.ask.toFixed(2)}</td>
                      <td className="px-2 font-medium">{ce?.ltp.toFixed(2)}</td>
                      <td className="px-1">
                        <TradeButtons
                          disabled={!ce || b.legs.length >= MAX_LEGS}
                          onTrade={(s) => addLeg(s, 'CE', k)}
                          label={`${k} CE`}
                        />
                      </td>
                      <td
                        className={`bg-slate-50 px-2 text-center font-semibold ${isAtm ? 'text-indigo-700' : ''}`}
                      >
                        {level(k)}
                      </td>
                      <td className="px-1 text-left">
                        <TradeButtons
                          disabled={!pe || b.legs.length >= MAX_LEGS}
                          onTrade={(s) => addLeg(s, 'PE', k)}
                          label={`${k} PE`}
                        />
                      </td>
                      <td className="px-2 font-medium">{pe?.ltp.toFixed(2)}</td>
                      <td className="px-2">{pe?.bid.toFixed(2)}</td>
                      <td className="px-2">{pe?.ask.toFixed(2)}</td>
                      <td className="px-2 text-slate-500">
                        {pe ? pe.oi.toLocaleString('en-IN') : ''}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>

        <div className="space-y-4">
          <Card title="Presets">
            <div className="grid gap-2">
              {PRESETS.map((p) => (
                <button
                  key={p.id}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-left hover:border-indigo-300 hover:bg-indigo-50"
                  onClick={() => {
                    b.setLegs(buildPreset(p.id, c.rows, c.spot));
                    b.setName(p.label);
                  }}
                >
                  <span className="text-sm font-medium">{p.label}</span>
                  <span className="block text-xs text-slate-500">{p.description}</span>
                </button>
              ))}
            </div>
          </Card>

          <Card
            title={`Legs (${b.legs.length}/${MAX_LEGS})`}
            actions={
              b.legs.length > 0 && (
                <Button variant="ghost" onClick={b.clear}>
                  Clear
                </Button>
              )
            }
          >
            {b.legs.length === 0 ? (
              <p className="text-sm text-slate-600">
                Pick a preset or click B / S in the chain to add up to 4 legs.
              </p>
            ) : (
              <div className="space-y-2">
                {b.legs.map((leg, i) => (
                  <LegRow
                    key={i}
                    leg={leg}
                    strikes={strikes}
                    row={rowsByKey.get(`${leg.strike}|${leg.type}`)}
                    lotSize={c.lotSize}
                    onChange={(patch) => b.updateLeg(i, patch)}
                    onRemove={() => b.removeLeg(i)}
                  />
                ))}
              </div>
            )}
            <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
              <Field label="Strategy name">
                <input
                  className={inputCls}
                  maxLength={100}
                  value={b.name}
                  placeholder="e.g. December iron condor"
                  onChange={(e) => b.setName(e.target.value)}
                />
              </Field>
              {!legsValid && b.legs.length > 0 && (
                <Notice>
                  Every leg needs a strike and type that exist in this chain and at least 1 lot.
                </Notice>
              )}
              <ErrorBanner error={save.error} title="Could not save" />
              <ErrorBanner error={analyze.error} title="Could not analyse" />
              {save.isSuccess && !save.isPending && (
                <p className="text-sm text-emerald-700">Saved.</p>
              )}
              <div className="flex gap-2">
                <Button
                  variant="secondary"
                  className="flex-1"
                  disabled={!legsValid}
                  loading={save.isPending}
                  onClick={() => save.mutate()}
                >
                  {b.strategyId ? 'Update saved' : 'Save strategy'}
                </Button>
                <Button
                  className="flex-1"
                  disabled={!legsValid}
                  loading={analyze.isPending}
                  onClick={() => analyze.mutate()}
                >
                  Analyse →
                </Button>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

function TradeButtons({
  onTrade,
  disabled,
  label,
}: {
  onTrade: (s: Side) => void;
  disabled: boolean;
  label: string;
}) {
  return (
    <span className="inline-flex gap-0.5">
      <button
        aria-label={`Buy ${label}`}
        disabled={disabled}
        onClick={() => onTrade('BUY')}
        className="rounded bg-sky-100 px-1.5 py-0.5 font-semibold text-sky-800 hover:bg-sky-200 disabled:opacity-30"
      >
        B
      </button>
      <button
        aria-label={`Sell ${label}`}
        disabled={disabled}
        onClick={() => onTrade('SELL')}
        className="rounded bg-rose-100 px-1.5 py-0.5 font-semibold text-rose-800 hover:bg-rose-200 disabled:opacity-30"
      >
        S
      </button>
    </span>
  );
}

function LegRow({
  leg,
  strikes,
  row,
  lotSize,
  onChange,
  onRemove,
}: {
  leg: LegInput;
  strikes: number[];
  row: ChainRow | undefined;
  lotSize: number;
  onChange: (patch: Partial<LegInput>) => void;
  onRemove: () => void;
}) {
  const sel = 'rounded-md border border-slate-300 bg-white px-1.5 py-1 text-sm';
  const premiumTotal = row ? row.ltp * leg.lots * lotSize : null;
  return (
    <div className="rounded-lg border border-slate-200 p-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <select
          aria-label="Side"
          className={`${sel} ${leg.side === 'BUY' ? 'text-sky-800' : 'text-rose-800'} font-semibold`}
          value={leg.side}
          onChange={(e) => onChange({ side: e.target.value as Side })}
        >
          <option value="BUY">BUY</option>
          <option value="SELL">SELL</option>
        </select>
        <select
          aria-label="Strike"
          className={`${sel} num`}
          value={leg.strike}
          onChange={(e) => onChange({ strike: Number(e.target.value) })}
        >
          {strikes.map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </select>
        <select
          aria-label="Type"
          className={sel}
          value={leg.type}
          onChange={(e) => onChange({ type: e.target.value as OptionType })}
        >
          <option value="CE">CE</option>
          <option value="PE">PE</option>
        </select>
        <input
          aria-label="Lots"
          type="number"
          min={1}
          max={1000}
          step={1}
          className={`${sel} num w-16`}
          value={leg.lots}
          onChange={(e) => onChange({ lots: Math.max(1, Math.floor(Number(e.target.value) || 1)) })}
        />
        <span className="text-xs text-slate-500">lot{leg.lots > 1 ? 's' : ''}</span>
        <button
          aria-label="Remove leg"
          onClick={onRemove}
          className="ml-auto rounded px-2 py-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        >
          ✕
        </button>
      </div>
      <p className="num mt-1 text-xs text-slate-600">
        {row ? (
          <>
            LTP {row.ltp.toFixed(2)} (bid {row.bid.toFixed(2)} / ask {row.ask.toFixed(2)}) ·{' '}
            {leg.side === 'BUY' ? 'pay' : 'receive'} {rupees(premiumTotal!)}
          </>
        ) : (
          <span className="text-amber-700">
            {leg.strike} {leg.type} is not in this chain
          </span>
        )}
      </p>
    </div>
  );
}
