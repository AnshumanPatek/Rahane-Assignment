import { normCdf, normPdf } from './normal';
import { DAYS_PER_YEAR } from './time';
import type { Greeks, OptionType } from './types';

/**
 * Black–Scholes for European options with no dividends (q = 0).
 *
 *   d1 = [ln(S/K) + (r + σ²/2)·T] / (σ·√T)
 *   d2 = d1 − σ·√T
 *   Call = S·N(d1) − K·e^(−rT)·N(d2)
 *   Put  = K·e^(−rT)·N(−d2) − S·N(−d1)
 *
 * S = spot, K = strike, T = years to expiry, r = annual continuously-compounded
 * risk-free rate, σ = annual volatility (0.15 = 15%).
 *
 * Index options in India are European and cash settled, so Black–Scholes applies
 * directly. Using spot with q = 0 ignores the index's dividend yield; see the README.
 */

export interface BsParams {
  spot: number;
  strike: number;
  /** Years to expiry. */
  t: number;
  /** Risk-free rate, e.g. 0.065. */
  r: number;
  /** Volatility, e.g. 0.15. */
  sigma: number;
}

export function d1d2({ spot, strike, t, r, sigma }: BsParams): { d1: number; d2: number } {
  const volSqrtT = sigma * Math.sqrt(t);
  const d1 = (Math.log(spot / strike) + (r + 0.5 * sigma * sigma) * t) / volSqrtT;
  return { d1, d2: d1 - volSqrtT };
}

/** Value at expiry of one long option: max(S − K, 0) for a call, max(K − S, 0) for a put. */
export function intrinsic(type: OptionType, spot: number, strike: number): number {
  return type === 'CE' ? Math.max(spot - strike, 0) : Math.max(strike - spot, 0);
}

/** Fair price of one unit of one long option. */
export function bsPrice(type: OptionType, p: BsParams): number {
  // Degenerate inputs: at expiry the option is worth its intrinsic value; with zero
  // volatility it is worth the discounted intrinsic value of the forward.
  if (p.t <= 0) return intrinsic(type, p.spot, p.strike);
  const df = Math.exp(-p.r * p.t); // discount factor e^(−rT)
  if (p.sigma <= 0) {
    return type === 'CE'
      ? Math.max(p.spot - p.strike * df, 0)
      : Math.max(p.strike * df - p.spot, 0);
  }

  const { d1, d2 } = d1d2(p);
  if (type === 'CE') {
    return p.spot * normCdf(d1) - p.strike * df * normCdf(d2);
  }
  return p.strike * df * normCdf(-d2) - p.spot * normCdf(-d1);
}

/**
 * dPrice/dσ for one unit, per 1.00 of volatility (NOT per point).
 * Used by the IV solver's Newton step. vega = S·n(d1)·√T.
 */
export function bsVegaRaw(p: BsParams): number {
  if (p.t <= 0 || p.sigma <= 0) return 0;
  const { d1 } = d1d2(p);
  return p.spot * normPdf(d1) * Math.sqrt(p.t);
}

/**
 * Greeks of one unit of one LONG option, in trader units:
 *   delta  per ₹1 move in spot           Call: N(d1)       Put: N(d1) − 1
 *   gamma  per ₹1 move in spot           n(d1) / (S·σ·√T)  (same for calls and puts)
 *   theta  per CALENDAR day              annual theta / 365
 *            Call annual: −S·n(d1)·σ/(2√T) − r·K·e^(−rT)·N(d2)
 *            Put  annual: −S·n(d1)·σ/(2√T) + r·K·e^(−rT)·N(−d2)
 *   vega   per 1 point of IV (0.01)      S·n(d1)·√T / 100
 *
 * Signs for sold legs and lots × lot size are applied by the caller (analyze.ts).
 */
export function bsGreeks(type: OptionType, p: BsParams): Greeks {
  if (p.t <= 0 || p.sigma <= 0) {
    // No time or no volatility: delta is a step function, the rest vanish.
    const itm = type === 'CE' ? p.spot > p.strike : p.spot < p.strike;
    return { delta: itm ? (type === 'CE' ? 1 : -1) : 0, gamma: 0, theta: 0, vega: 0 };
  }

  const { d1, d2 } = d1d2(p);
  const sqrtT = Math.sqrt(p.t);
  const pdf = normPdf(d1);
  const df = Math.exp(-p.r * p.t);

  const delta = type === 'CE' ? normCdf(d1) : normCdf(d1) - 1;
  const gamma = pdf / (p.spot * p.sigma * sqrtT);

  const decay = (-p.spot * pdf * p.sigma) / (2 * sqrtT);
  const thetaAnnual =
    type === 'CE'
      ? decay - p.r * p.strike * df * normCdf(d2)
      : decay + p.r * p.strike * df * normCdf(-d2);

  return {
    delta,
    gamma,
    theta: thetaAnnual / DAYS_PER_YEAR,
    vega: (p.spot * pdf * sqrtT) / 100,
  };
}
