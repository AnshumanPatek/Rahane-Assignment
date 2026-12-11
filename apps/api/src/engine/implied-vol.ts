import { bsPrice, bsVegaRaw } from './black-scholes';
import type { IvResult, OptionType } from './types';

/** Search range for volatility: 0.01% to 500% a year. */
export const IV_MIN = 1e-4;
export const IV_MAX = 5;
/** Stop when the model price is within this many rupees of the market price. */
export const PRICE_TOLERANCE = 1e-8;
export const MAX_ITERATIONS = 100;

export interface IvParams {
  /** The market price (LTP) to match. */
  price: number;
  spot: number;
  strike: number;
  t: number;
  r: number;
  type: OptionType;
}

/**
 * No-arbitrage bounds for a European option price (no dividends):
 *   Call: max(0, S − K·e^(−rT)) ≤ C ≤ S
 *   Put:  max(0, K·e^(−rT) − S) ≤ P ≤ K·e^(−rT)
 *
 * The lower bound is the DISCOUNTED intrinsic value, which is what Black–Scholes
 * returns as σ → 0. A deep in-the-money European put can fairly trade below its
 * plain intrinsic value K − S, so we use the discounted bound rather than K − S.
 */
export function priceBounds(
  type: OptionType,
  spot: number,
  strike: number,
  t: number,
  r: number,
): { lower: number; upper: number } {
  const pvStrike = strike * Math.exp(-r * t);
  return type === 'CE'
    ? { lower: Math.max(0, spot - pvStrike), upper: spot }
    : { lower: Math.max(0, pvStrike - spot), upper: pvStrike };
}

/**
 * Implied volatility: the σ for which Black–Scholes equals the market price.
 *
 * There is no closed form, so we solve numerically:
 *   1. Reject prices outside the no-arbitrage bounds (no σ can produce them).
 *   2. Newton–Raphson: σ ← σ − (BS(σ) − price) / vega(σ). Converges in 3–6 steps
 *      for normal inputs.
 *   3. BS price rises with σ, so we also keep a bracket [lo, hi] that always contains
 *      the answer. If vega is ~0 (deep ITM/OTM) or a Newton step jumps out of the
 *      bracket, we take a bisection step instead. That makes the solver safe for any
 *      input: it can be slow but never diverges.
 *
 * Never throws. A leg without an IV is reported through `status`.
 */
export function solveIv({ price, spot, strike, t, r, type }: IvParams): IvResult {
  if (!Number.isFinite(price) || t <= 0) {
    return { iv: null, status: 'NO_CONVERGENCE', iterations: 0 };
  }

  const { lower, upper } = priceBounds(type, spot, strike, t, r);
  // At or below the lower bound no positive volatility produces the price.
  if (price <= lower + PRICE_TOLERANCE) {
    return { iv: null, status: 'BELOW_INTRINSIC', iterations: 0 };
  }
  if (price >= upper) {
    return { iv: null, status: 'ABOVE_MAX', iterations: 0 };
  }

  const p = { spot, strike, t, r };
  let lo = IV_MIN;
  let hi = IV_MAX;
  if (bsPrice(type, { ...p, sigma: hi }) < price) {
    // Would need more than 500% volatility: treat as no solution.
    return { iv: null, status: 'NO_CONVERGENCE', iterations: 0 };
  }

  // Brenner–Subrahmanyam starting guess, exact-ish for at-the-money options:
  //   σ ≈ √(2π/T) · price / S
  let sigma = Math.sqrt((2 * Math.PI) / t) * (price / spot);
  if (!(sigma > lo && sigma < hi)) sigma = 0.3;

  for (let i = 1; i <= MAX_ITERATIONS; i++) {
    const diff = bsPrice(type, { ...p, sigma }) - price;
    if (Math.abs(diff) < PRICE_TOLERANCE) {
      return { iv: sigma, status: 'OK', iterations: i };
    }

    // Tighten the bracket: price too high means σ is too high.
    if (diff > 0) hi = sigma;
    else lo = sigma;

    if (hi - lo < 1e-12) {
      // The bracket is narrower than any meaningful IV difference.
      return { iv: sigma, status: 'OK', iterations: i };
    }

    const vega = bsVegaRaw({ ...p, sigma });
    const newton = sigma - diff / vega;
    sigma = vega > 1e-12 && newton > lo && newton < hi ? newton : 0.5 * (lo + hi);
  }

  return { iv: null, status: 'NO_CONVERGENCE', iterations: MAX_ITERATIONS };
}
