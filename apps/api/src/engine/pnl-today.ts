import { bsPrice } from './black-scholes';
import { IV_MIN } from './implied-vol';
import { expiryPnl, legQuantity, sideSign } from './payoff';
import { DAYS_PER_YEAR } from './time';
import type { CurvePoint, Leg } from './types';

/** A leg with the volatility to value it at (its implied volatility). */
export interface PricedLeg extends Leg {
  iv: number;
}

export interface TodayParams {
  /** Years to expiry at the snapshot. */
  t: number;
  r: number;
  /** IV points to add to every leg (e.g. +2 means 15% → 17%). Default 0. */
  ivShiftPoints?: number;
  /** Calendar days to move the valuation date forward. Default 0. */
  daysForward?: number;
}

/**
 * Theoretical P&L of the strategy "today" if the underlying were at `spot`:
 *
 *   Σ sign × qty × ( BS(spot, K, T', r, σ_leg + shift) − premium )
 *
 * where T' = T − daysForward / 365. This is what the position would be marked at if
 * the spot moved instantly (or after `daysForward` days) and each leg kept its own IV.
 * When T' reaches 0 it equals the expiry payoff.
 */
export function todayPnl(legs: PricedLeg[], spot: number, lotSize: number, p: TodayParams): number {
  const t = Math.max(p.t - (p.daysForward ?? 0) / DAYS_PER_YEAR, 0);
  const shift = (p.ivShiftPoints ?? 0) / 100;
  let total = 0;
  for (const leg of legs) {
    const sigma = Math.max(leg.iv + shift, IV_MIN);
    const value = bsPrice(leg.type, { spot, strike: leg.strike, t, r: p.r, sigma });
    total += sideSign(leg) * legQuantity(leg, lotSize) * (value - leg.premium);
  }
  return total;
}

export interface CurveOptions {
  spot: number;
  lotSize: number;
  /** Extra x values that must be on the curve exactly (e.g. breakevens). */
  mustInclude?: number[];
  /** Number of evenly spaced points. Default 200. */
  points?: number;
}

/**
 * Spot prices to draw the chart over. The interesting part of a payoff is around the
 * strikes, the spot and the breakevens, so the range is that span padded on each side
 * by half its width, or 3% of spot, whichever is larger. Strikes, breakevens and the
 * spot are added as exact points so the expiry line's kinks are drawn sharply.
 */
export function curveGrid(legs: Leg[], opts: CurveOptions): number[] {
  const strikes = legs.map((l) => l.strike);
  const extra = (opts.mustInclude ?? []).filter((x) => Number.isFinite(x) && x > 0);
  const anchors = [opts.spot, ...strikes, ...extra];
  const min = Math.min(...anchors);
  const max = Math.max(...anchors);
  const pad = Math.max((max - min) * 0.5, opts.spot * 0.03);
  const lo = Math.max(0, min - pad);
  const hi = max + pad;
  const n = opts.points ?? 200;
  const step = (hi - lo) / (n - 1);

  const xs = new Set<number>();
  for (let i = 0; i < n; i++) xs.add(lo + i * step);
  for (const x of anchors) xs.add(x);
  return [...xs].sort((a, b) => a - b);
}

/**
 * Both curves on one grid: expiry payoff (always) and P&L today (only if every leg
 * has an IV; otherwise null, never a misleading partial curve).
 */
export function buildCurve(
  legs: Leg[],
  pricedLegs: PricedLeg[] | null,
  opts: CurveOptions,
  today: TodayParams,
): CurvePoint[] {
  return curveGrid(legs, opts).map((spot) => ({
    spot,
    expiry: expiryPnl(legs, spot, opts.lotSize),
    today: pricedLegs ? todayPnl(pricedLegs, spot, opts.lotSize, today) : null,
  }));
}
