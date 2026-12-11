'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { ExplainPanel } from '@/components/explain-panel';
import { PayoffChart } from '@/components/payoff-chart';
import { Card, ErrorBanner, Notice, Skeleton, Spinner } from '@/components/ui';
import { api } from '@/lib/api';
import { ist, level, moneyOrUnlimited, num, pct, rupees } from '@/lib/format';
import type { Analysis, Greeks, IvStatus } from '@/lib/types';

const IV_STATUS_LABEL: Record<Exclude<IvStatus, 'OK'>, string> = {
  BELOW_INTRINSIC: 'No IV: price below intrinsic',
  ABOVE_MAX: 'No IV: price above maximum',
  NO_CONVERGENCE: 'No IV: solver did not converge',
};

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export default function ResultsPage() {
  const { id } = useParams<{ id: string }>();
  const result = useQuery({
    queryKey: ['analysis', id],
    queryFn: () => api<Analysis>(`/analysis/${id}`),
  });

  if (result.isPending) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24" />
        <Skeleton className="h-96" />
      </div>
    );
  }
  if (result.error) return <ErrorBanner error={result.error} title="Could not load the result" />;
  return <Results a={result.data} />;
}

function Results({ a }: { a: Analysis }) {
  const [ivShift, setIvShift] = useState(0);
  const [days, setDays] = useState(0);
  const what = useDebounced({ ivShift, days }, 200);
  const maxDays = Math.max(0, Math.ceil(a.daysToExpiry) - 1);
  const whatIfActive = what.ivShift !== 0 || what.days !== 0;

  // The what-if sliders re-run the engine on the server without saving the result.
  const preview = useQuery({
    queryKey: ['what-if', a.id, what.ivShift, what.days],
    enabled: whatIfActive && a.greeksComplete,
    placeholderData: (prev) => prev,
    queryFn: () =>
      api<Analysis>('/analysis', {
        body: {
          chainId: a.chain.id,
          legs: a.legs.map(({ side, type, strike, lots }) => ({ side, type, strike, lots })),
          ivShiftPoints: what.ivShift,
          daysForward: what.days,
          persist: false,
        },
      }),
  });

  const curve = whatIfActive && preview.data ? preview.data.curve : a.curve;
  const todayLabel = whatIfActive
    ? `Today, IV ${what.ivShift >= 0 ? '+' : ''}${what.ivShift} pts, +${what.days} d`
    : 'Today (Black–Scholes)';
  const p = a.payoff;
  const legsTotal = (k: keyof Greeks) => a.netGreeks[k];

  return (
    <div className="space-y-4">
      <div>
        <Link href={`/chains/${a.chain.id}`} className="text-sm text-indigo-600 hover:underline">
          ← Back to builder
        </Link>
        <h1 className="mt-1 text-2xl font-semibold">{a.strategyName ?? 'Strategy analysis'}</h1>
        <p className="num mt-1 text-sm text-slate-600">
          {a.chain.symbol} {a.chain.expiry} · spot {level(a.chain.spot)} · lot {a.chain.lotSize} ·
          snapshot {ist(a.chain.snapshotTime)} · {num(a.daysToExpiry, 2)} days to expiry (T ={' '}
          {num(a.timeToExpiryYears, 6)} y) · r = {pct(a.riskFreeRate)}
        </p>
      </div>

      {a.warnings.length > 0 && (
        <Notice>
          <ul className="list-disc space-y-1 pl-4">
            {a.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </Notice>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat
          label={
            p.netPremiumType === 'CREDIT'
              ? 'Net premium received'
              : p.netPremiumType === 'DEBIT'
                ? 'Net premium paid'
                : 'Net premium'
          }
        >
          {rupees(Math.abs(p.netPremium))}
          <span className="ml-1 text-xs font-normal text-slate-500">
            {p.netPremiumType.toLowerCase()}
          </span>
        </Stat>
        <Stat label="Max profit" tone={p.maxProfit === 'UNLIMITED' ? 'emph' : undefined}>
          {moneyOrUnlimited(p.maxProfit)}
        </Stat>
        <Stat label="Max loss" tone={p.maxLoss === 'UNLIMITED' ? 'warn' : undefined}>
          {moneyOrUnlimited(p.maxLoss)}
        </Stat>
        <Stat label={`Breakeven${p.breakevens.length === 1 ? '' : 's'} at expiry`}>
          {p.breakevens.length ? p.breakevens.map(level).join(' · ') : 'None'}
        </Stat>
      </div>

      <Card
        title="Payoff: P&L in ₹ against the underlying price"
        actions={
          preview.isFetching && (
            <span className="flex items-center gap-2 text-xs text-slate-500">
              <Spinner className="h-3 w-3" /> updating
            </span>
          )
        }
      >
        <PayoffChart
          curve={curve}
          spot={a.chain.spot}
          breakevens={p.breakevens}
          todayLabel={todayLabel}
        />
        <p className="mt-2 text-xs text-slate-500">
          Profit at expiry: {rangesText(p.profitRanges)}. Loss at expiry: {rangesText(p.lossRanges)}
          . Max profit, max loss and breakevens are computed exactly from the strikes, not read off
          this chart.
        </p>

        <div className="mt-4 grid gap-4 border-t border-slate-100 pt-4 md:grid-cols-2">
          <Slider
            label="Implied volatility shift"
            value={ivShift}
            display={`${ivShift >= 0 ? '+' : ''}${ivShift} pts`}
            min={-10}
            max={10}
            step={1}
            disabled={!a.greeksComplete}
            onChange={setIvShift}
          />
          <Slider
            label="Days forward"
            value={days}
            display={`+${days} day${days === 1 ? '' : 's'}`}
            min={0}
            max={maxDays}
            step={1}
            disabled={!a.greeksComplete || maxDays === 0}
            onChange={setDays}
          />
          <p className="text-xs text-slate-500 md:col-span-2">
            The sliders move only the dashed &ldquo;today&rdquo; curve (each leg keeps its own IV
            plus the shift). The expiry line, the figures above and the Greeks below stay at the
            snapshot.
            {(ivShift !== 0 || days !== 0) && (
              <button
                className="ml-2 text-indigo-600 hover:underline"
                onClick={() => {
                  setIvShift(0);
                  setDays(0);
                }}
              >
                Reset
              </button>
            )}
          </p>
          {preview.error && (
            <div className="md:col-span-2">
              <ErrorBanner error={preview.error} title="What-if failed" />
            </div>
          )}
        </div>
      </Card>

      <Card title="Legs, implied volatility and Greeks">
        <div className="overflow-x-auto">
          <table className="num w-full text-right text-sm">
            <thead className="text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="py-2 text-left">Leg</th>
                <th>Qty</th>
                <th>Premium</th>
                <th>IV</th>
                <th title="₹ change per ₹1 move in the underlying">Delta</th>
                <th title="Change in delta per ₹1 move">Gamma</th>
                <th title="₹ change per calendar day">Theta / day</th>
                <th title="₹ change per 1 point of IV">Vega / IV pt</th>
              </tr>
            </thead>
            <tbody>
              {a.legs.map((l, i) => (
                <tr key={i} className="border-t border-slate-100">
                  <td className="py-2 text-left">
                    <span
                      className={`mr-2 rounded px-1.5 py-0.5 text-xs font-semibold ${l.side === 'BUY' ? 'bg-sky-100 text-sky-800' : 'bg-rose-100 text-rose-800'}`}
                    >
                      {l.side}
                    </span>
                    {level(l.strike)} {l.type}
                  </td>
                  <td>
                    {l.lots} × {a.chain.lotSize}
                  </td>
                  <td>{l.premium.toFixed(2)}</td>
                  <td>
                    {l.iv !== null ? (
                      pct(l.iv)
                    ) : (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-900">
                        {IV_STATUS_LABEL[l.ivStatus as Exclude<IvStatus, 'OK'>]}
                      </span>
                    )}
                  </td>
                  <GreekCells g={l.greeks} />
                </tr>
              ))}
              <tr className="border-t-2 border-slate-300 font-semibold">
                <td className="py-2 text-left">Net{!a.greeksComplete && ' (legs with IV only)'}</td>
                <td />
                <td />
                <td />
                <td>{num(legsTotal('delta'), 2)}</td>
                <td>{num(legsTotal('gamma'), 4)}</td>
                <td>{rupees(legsTotal('theta'))}</td>
                <td>{rupees(legsTotal('vega'))}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Greeks are for the whole position: signed for sold legs and multiplied by lots × lot size.
          Theta is per calendar day, vega per 1 point of IV.
        </p>
      </Card>

      {a.id && <ExplainPanel resultId={a.id} initial={a.explanation ?? null} />}
    </div>
  );
}

function GreekCells({ g }: { g: Greeks | null }) {
  if (!g)
    return (
      <td colSpan={4} className="text-center text-xs text-slate-400">
        n/a
      </td>
    );
  return (
    <>
      <td>{num(g.delta, 2)}</td>
      <td>{num(g.gamma, 4)}</td>
      <td>{rupees(g.theta)}</td>
      <td>{rupees(g.vega)}</td>
    </>
  );
}

function Stat({
  label,
  children,
  tone,
}: {
  label: string;
  children: ReactNode;
  tone?: 'warn' | 'emph';
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p
        className={`num mt-1 text-lg font-semibold ${tone === 'warn' ? 'text-red-700' : 'text-slate-900'}`}
      >
        {tone === 'warn' && (
          <span aria-hidden className="mr-1">
            ⚠
          </span>
        )}
        {children}
      </p>
    </div>
  );
}

function Slider({
  label,
  value,
  display,
  min,
  max,
  step,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  display: string;
  min: number;
  max: number;
  step: number;
  disabled?: boolean;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block text-sm">
      <span className="flex justify-between font-medium text-slate-700">
        {label} <span className="num text-slate-900">{display}</span>
      </span>
      <input
        type="range"
        className="mt-2 w-full accent-indigo-600 disabled:opacity-40"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}

function rangesText(ranges: Array<[number, number | null]>): string {
  if (ranges.length === 0) return 'never';
  return ranges
    .map(([lo, hi]) =>
      hi === null
        ? lo === 0
          ? 'anywhere'
          : `above ${level(lo)}`
        : lo === 0
          ? `below ${level(hi)}`
          : `${level(lo)} to ${level(hi)}`,
    )
    .join(', ');
}
