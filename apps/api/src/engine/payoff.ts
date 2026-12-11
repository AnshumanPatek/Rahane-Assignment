import { intrinsic } from './black-scholes';
import { UNLIMITED, type Leg, type PayoffSummary } from './types';

/** Values closer to zero than this (in ₹) are treated as exactly zero. */
const ZERO_EPS = 1e-9;

/** +1 for a bought leg, −1 for a sold leg. */
export function sideSign(leg: Pick<Leg, 'side'>): 1 | -1 {
  return leg.side === 'BUY' ? 1 : -1;
}

/** Units in the leg: lots × lot size (always positive). */
export function legQuantity(leg: Pick<Leg, 'lots'>, lotSize: number): number {
  return leg.lots * lotSize;
}

/**
 * P&L of one leg at expiry, in ₹, if the underlying settles at `spot`.
 *   BUY : (+1) × qty × (intrinsic − premium)  → you paid the premium, you receive intrinsic
 *   SELL: (−1) × qty × (intrinsic − premium)  → you received the premium, you pay intrinsic
 */
export function legExpiryPnl(leg: Leg, spot: number, lotSize: number): number {
  return (
    sideSign(leg) *
    legQuantity(leg, lotSize) *
    (intrinsic(leg.type, spot, leg.strike) - leg.premium)
  );
}

/** P&L of the whole strategy at expiry, in ₹. */
export function expiryPnl(legs: Leg[], spot: number, lotSize: number): number {
  let total = 0;
  for (const leg of legs) total += legExpiryPnl(leg, spot, lotSize);
  return total;
}

/**
 * Net premium in ₹ for the whole position. Positive means you pay it (a debit),
 * negative means you receive it (a credit).
 */
export function netPremium(legs: Leg[], lotSize: number): number {
  let total = 0;
  for (const leg of legs) total += sideSign(leg) * legQuantity(leg, lotSize) * leg.premium;
  return total;
}

/**
 * Exact payoff analysis at expiry.
 *
 * Why this is exact: each leg's payoff is a straight line with one kink at its strike.
 * The sum is therefore piecewise linear, with kinks only at the strikes. So:
 *   - Between kinks the P&L is a straight line, and its maximum and minimum on
 *     [0, highest strike] are always at a kink or at S = 0. We evaluate exactly there.
 *   - Above the highest strike every call is in the money and every put is worthless,
 *     so the slope is Σ (sign × qty) over the CALL legs. A positive slope means profit
 *     grows without limit; a negative slope means loss grows without limit.
 *   - Below the lowest strike the line runs down to S = 0, which is finite, so puts can
 *     never make profit or loss "unlimited".
 *   - Breakevens are where a straight segment crosses zero: found by linear
 *     interpolation, which is exact for a straight line, not read off a sampled grid.
 */
export function analyzePayoff(legs: Leg[], lotSize: number): PayoffSummary {
  const strikes = [...new Set(legs.map((l) => l.strike))].sort((a, b) => a - b);
  const xs = [0, ...strikes.filter((k) => k > 0)];
  const vs = xs.map((x) => expiryPnl(legs, x, lotSize));

  const rightSlope = legs
    .filter((l) => l.type === 'CE')
    .reduce((s, l) => s + sideSign(l) * legQuantity(l, lotSize), 0);

  const best = Math.max(...vs);
  const worst = Math.min(...vs);
  const maxProfit = rightSlope > 0 ? UNLIMITED : best;
  // Loss is reported as a positive number of rupees.
  const maxLoss = rightSlope < 0 ? UNLIMITED : -worst;

  const { points, ranges } = findBreakevens(xs, vs, rightSlope);

  const premium = netPremium(legs, lotSize);
  const zones = profitAndLossRanges(legs, lotSize, points);
  return {
    netPremium: premium,
    netPremiumType: premium > ZERO_EPS ? 'DEBIT' : premium < -ZERO_EPS ? 'CREDIT' : 'ZERO',
    maxProfit: typeof maxProfit === 'number' ? normalizeZero(maxProfit) : maxProfit,
    maxLoss: typeof maxLoss === 'number' ? normalizeZero(maxLoss) : maxLoss,
    breakevens: points,
    breakevenRanges: ranges,
    profitRanges: zones.profit,
    lossRanges: zones.loss,
  };
}

/**
 * Underlying ranges at expiry where the strategy makes money and where it loses.
 * The P&L only changes sign at a breakeven, so we test one point inside each
 * interval between consecutive breakevens. `null` as an upper bound means "and above".
 */
export function profitAndLossRanges(
  legs: Leg[],
  lotSize: number,
  breakevens: number[],
): { profit: Array<[number, number | null]>; loss: Array<[number, number | null]> } {
  const bounds = [0, ...breakevens.filter((b) => b > 0)];
  const profit: Array<[number, number | null]> = [];
  const loss: Array<[number, number | null]> = [];
  const push = (list: Array<[number, number | null]>, lo: number, hi: number | null) => {
    const prev = list[list.length - 1];
    if (prev && prev[1] === lo)
      prev[1] = hi; // merge across a breakeven the line only touches
    else list.push([lo, hi]);
  };

  for (let i = 0; i < bounds.length; i++) {
    const lo = bounds[i]!;
    const hi = i + 1 < bounds.length ? bounds[i + 1]! : null;
    const probe = hi === null ? lo + 1 : (lo + hi) / 2;
    const v = expiryPnl(legs, probe, lotSize);
    if (v > ZERO_EPS) push(profit, lo, hi);
    else if (v < -ZERO_EPS) push(loss, lo, hi);
  }
  return { profit, loss };
}

/**
 * Zero crossings of a piecewise-linear function given by its kinks (xs, vs) and the
 * slope after the last kink.
 */
export function findBreakevens(
  xs: number[],
  vs: number[],
  rightSlope: number,
): { points: number[]; ranges: Array<[number, number]> } {
  const points: number[] = [];
  const ranges: Array<[number, number]> = [];
  const isZero = (v: number) => Math.abs(v) < ZERO_EPS;

  for (let i = 0; i < xs.length; i++) {
    const x0 = xs[i]!;
    const v0 = vs[i]!;
    if (isZero(v0)) points.push(x0);

    if (i + 1 < xs.length) {
      const x1 = xs[i + 1]!;
      const v1 = vs[i + 1]!;
      if (isZero(v0) && isZero(v1)) {
        ranges.push([x0, x1]);
      } else if (!isZero(v0) && !isZero(v1) && Math.sign(v0) !== Math.sign(v1)) {
        // Straight line through (x0, v0) and (x1, v1) hits zero at:
        points.push(x0 + ((0 - v0) * (x1 - x0)) / (v1 - v0));
      }
    }
  }

  // Right tail: v(S) = vLast + rightSlope × (S − xLast) for S > xLast.
  const xLast = xs[xs.length - 1]!;
  const vLast = vs[vs.length - 1]!;
  if (!isZero(vLast) && rightSlope !== 0 && Math.sign(vLast) !== Math.sign(rightSlope)) {
    points.push(xLast - vLast / rightSlope);
  }

  // A point that is the end of a zero range is described by the range already.
  const inRange = (p: number) => ranges.some(([a, b]) => p >= a - ZERO_EPS && p <= b + ZERO_EPS);
  const unique = [...new Set(points)].filter((p) => !inRange(p)).sort((a, b) => a - b);
  return { points: unique, ranges };
}

/** Turn −0 into 0 so JSON and the UI never show "-0". */
function normalizeZero(v: number): number {
  return v === 0 ? 0 : v;
}
