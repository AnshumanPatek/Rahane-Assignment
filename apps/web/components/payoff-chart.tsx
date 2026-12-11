'use client';

import {
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { level, rupees } from '@/lib/format';
import type { Analysis } from '@/lib/types';

const EXPIRY = '#257de0'; // categorical slot 1
const TODAY = '#f47230'; // categorical slot 2
const INK_2 = '#64748b';

const compact = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 });

/**
 * Expiry payoff (solid) and theoretical P&L today (dashed) on one ₹ axis.
 * The curve already contains the strikes and breakevens as exact points, so the
 * kinks and zero crossings are drawn where they really are.
 */
export function PayoffChart({
  curve,
  spot,
  breakevens,
  todayLabel,
}: {
  curve: Analysis['curve'];
  spot: number;
  breakevens: number[];
  todayLabel: string;
}) {
  const hasToday = curve.some((p) => p.today !== null);
  // Headroom so the profit plateau and the labels never touch the plot edge.
  const values = curve.flatMap((p) => (p.today === null ? [p.expiry] : [p.expiry, p.today]));
  const yMin = Math.min(0, ...values);
  const yMax = Math.max(0, ...values);
  const pad = (yMax - yMin) * 0.12 || 1;
  const step = 10 ** Math.floor(Math.log10(yMax - yMin + pad * 2)) / 2; // round axis ends
  const yLo = Math.floor((yMin - pad) / step) * step;
  const yHi = Math.ceil((yMax + pad) / step) * step;
  return (
    <div
      className="h-[380px] w-full"
      role="img"
      aria-label="Payoff chart: profit and loss against the underlying price"
    >
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={curve} margin={{ top: 24, right: 16, bottom: 8, left: 8 }}>
          <CartesianGrid stroke="#e2e8f0" strokeDasharray="0" vertical={false} />
          <XAxis
            dataKey="spot"
            type="number"
            domain={['dataMin', 'dataMax']}
            tickFormatter={(v: number) => level(Math.round(v))}
            tick={{ fill: INK_2, fontSize: 12 }}
            stroke="#cbd5e1"
            tickCount={8}
          />
          <YAxis
            domain={[yLo, yHi]}
            tickFormatter={(v: number) => `₹${compact.format(v)}`}
            tick={{ fill: INK_2, fontSize: 12 }}
            stroke="#cbd5e1"
            width={64}
          />
          <Tooltip
            formatter={(v, name) => [typeof v === 'number' ? rupees(v, { sign: true }) : '–', name]}
            labelFormatter={(l) => `Underlying ${level(Number(l))}`}
            contentStyle={{ borderRadius: 8, borderColor: '#e2e8f0', fontSize: 12 }}
          />
          <Legend
            verticalAlign="top"
            align="right"
            height={28}
            iconType="plainline"
            wrapperStyle={{ fontSize: 12, color: '#334155' }}
          />
          <ReferenceLine y={0} stroke="#94a3b8" strokeWidth={1} />
          <ReferenceLine
            x={spot}
            stroke="#334155"
            strokeDasharray="2 3"
            label={{ value: `Spot ${level(spot)}`, position: 'top', fill: '#334155', fontSize: 11 }}
          />
          {breakevens.map((b, i) => (
            <ReferenceLine
              key={b}
              x={b}
              stroke={INK_2}
              strokeDasharray="4 4"
              label={{
                value: `BE ${level(b)}`,
                position: i % 2 ? 'insideBottomRight' : 'insideBottomLeft',
                fill: INK_2,
                fontSize: 11,
              }}
            />
          ))}
          <Line
            name="At expiry"
            type="linear"
            dataKey="expiry"
            stroke={EXPIRY}
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
          />
          {hasToday && (
            <Line
              name={todayLabel}
              type="monotone"
              dataKey="today"
              stroke={TODAY}
              strokeWidth={2}
              strokeDasharray="6 4"
              dot={false}
              isAnimationActive={false}
            />
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
