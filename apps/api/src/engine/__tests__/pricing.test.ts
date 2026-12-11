import { bsGreeks, bsPrice } from '../black-scholes';
import { solveIv } from '../implied-vol';
import { normCdf } from '../normal';
import { yearsToExpiry } from '../time';
import { EngineError, type OptionType } from '../types';

describe('normCdf', () => {
  it('matches standard normal table values to ~1e-12', () => {
    expect(normCdf(0)).toBe(0.5);
    expect(normCdf(1)).toBeCloseTo(0.8413447460685429, 12);
    expect(normCdf(-1.96)).toBeCloseTo(0.024997895148220435, 12);
    expect(normCdf(3)).toBeCloseTo(0.9986501019683699, 12);
  });

  it('is symmetric: N(x) + N(−x) = 1', () => {
    for (const x of [0.1, 0.5, 1.3, 2.7, 6.5, 9]) {
      expect(normCdf(x) + normCdf(-x)).toBeCloseTo(1, 15);
    }
  });
});

describe('yearsToExpiry', () => {
  it('measures from the snapshot to 15:30 IST on expiry, in calendar days ÷ 365', () => {
    // 1 Dec 09:15 IST → 29 Dec 15:30 IST = 28 days + 6 h 15 m = 28.2604166… days
    const t = yearsToExpiry(new Date('2026-12-01T09:15:00+05:30'), '2026-12-29');
    expect(t).toBeCloseTo((28 + 6.25 / 24) / 365, 12);
  });

  it('does not depend on how the snapshot instant is written (UTC vs IST)', () => {
    const ist = yearsToExpiry(new Date('2026-12-01T09:15:00+05:30'), '2026-12-29');
    const utc = yearsToExpiry(new Date('2026-12-01T03:45:00Z'), '2026-12-29');
    expect(utc).toBe(ist);
  });

  it('rejects a snapshot at or after expiry', () => {
    expect(() => yearsToExpiry(new Date('2026-12-29T15:30:00+05:30'), '2026-12-29')).toThrow(
      EngineError,
    );
    expect(() => yearsToExpiry(new Date('2026-12-30T09:15:00+05:30'), '2026-12-29')).toThrow(
      EngineError,
    );
    // One minute before expiry is still valid.
    expect(yearsToExpiry(new Date('2026-12-29T15:29:00+05:30'), '2026-12-29')).toBeGreaterThan(0);
  });
});

describe('Black–Scholes price', () => {
  // Hull, "Options, Futures, and Other Derivatives", Example 15.6:
  // S = 42, K = 40, r = 10%, σ = 20%, T = 0.5 → d1 = 0.7693, d2 = 0.6278, c = 4.76, p = 0.81
  const hull = { spot: 42, strike: 40, r: 0.1, sigma: 0.2, t: 0.5 };

  it('reproduces the Hull textbook example', () => {
    expect(bsPrice('CE', hull)).toBeCloseTo(4.76, 2);
    expect(bsPrice('PE', hull)).toBeCloseTo(0.81, 2);
  });

  it('satisfies put–call parity C − P = S − K·e^(−rT) for prices from our pricer', () => {
    const spot = 24000;
    const r = 0.065;
    for (const strike of [22000, 23500, 24000, 24500, 26000]) {
      for (const t of [1 / 365, 7 / 365, 30 / 365, 1]) {
        for (const sigma of [0.1, 0.18, 0.45]) {
          const p = { spot, strike, t, r, sigma };
          const lhs = bsPrice('CE', p) - bsPrice('PE', p);
          const rhs = spot - strike * Math.exp(-r * t);
          expect(Math.abs(lhs - rhs)).toBeLessThan(1e-8);
        }
      }
    }
  });

  it('at expiry, is worth intrinsic value', () => {
    expect(bsPrice('CE', { spot: 24100, strike: 24000, t: 0, r: 0.065, sigma: 0.2 })).toBe(100);
    expect(bsPrice('PE', { spot: 24100, strike: 24000, t: 0, r: 0.065, sigma: 0.2 })).toBe(0);
  });
});

describe('Black–Scholes Greeks', () => {
  // Hull, Sections 19.4–19.8 (20-week example): S = 49, K = 50, r = 5%, σ = 20%,
  // T = 20/52 = 0.3846 → call delta 0.522, gamma 0.066, theta −4.31/year
  // (−0.0118/calendar day), vega 12.1 per 1.00 of σ (0.121 per IV point).
  const p = { spot: 49, strike: 50, r: 0.05, sigma: 0.2, t: 20 / 52 };

  it('reproduces the Hull call Greeks in trader units', () => {
    const g = bsGreeks('CE', p);
    expect(g.delta).toBeCloseTo(0.522, 3);
    expect(g.gamma).toBeCloseTo(0.066, 3);
    expect(g.theta).toBeCloseTo(-4.31 / 365, 4);
    expect(g.vega).toBeCloseTo(0.121, 3);
  });

  it('put delta = call delta − 1; gamma and vega are the same for calls and puts', () => {
    const c = bsGreeks('CE', p);
    const q = bsGreeks('PE', p);
    expect(q.delta).toBeCloseTo(c.delta - 1, 12);
    expect(q.gamma).toBeCloseTo(c.gamma, 12);
    expect(q.vega).toBeCloseTo(c.vega, 12);
  });

  it.each<OptionType>(['CE', 'PE'])(
    '%s Greeks agree with finite differences of the price',
    (type) => {
      const q = { spot: 24050, strike: 24200, t: 18 / 365, r: 0.065, sigma: 0.14 };
      const g = bsGreeks(type, q);
      const price = (o: Partial<typeof q>) => bsPrice(type, { ...q, ...o });

      const h = 0.5; // ₹0.50 bump in spot
      const delta = (price({ spot: q.spot + h }) - price({ spot: q.spot - h })) / (2 * h);
      const gamma =
        (price({ spot: q.spot + h }) - 2 * price({}) + price({ spot: q.spot - h })) / (h * h);
      const vega = price({ sigma: q.sigma + 0.01 }) - price({}); // per 1 IV point
      const theta = price({ t: q.t - 1 / 365 }) - price({}); // one calendar day passes

      expect(g.delta).toBeCloseTo(delta, 5);
      expect(g.gamma).toBeCloseTo(gamma, 5);
      expect(g.vega).toBeCloseTo(vega, 1); // forward difference: close, not exact
      expect(g.theta).toBeCloseTo(theta, 0);
    },
  );
});

describe('implied volatility solver', () => {
  const base = { spot: 24050, t: 28 / 365, r: 0.065 };

  it.each([
    ['CE', 24000, 0.15],
    ['CE', 24500, 0.35],
    ['PE', 23500, 0.8],
    ['PE', 24200, 0.12],
    ['CE', 22500, 0.2], // deep in the money
  ] as const)('recovers a known volatility: %s %d at σ = %d', (type, strike, sigma) => {
    const price = bsPrice(type, { ...base, strike, sigma });
    const res = solveIv({ ...base, strike, type, price });
    expect(res.status).toBe('OK');
    expect(res.iv).not.toBeNull();
    expect(res.iv!).toBeCloseTo(sigma, 6);
  });

  it('marks a price below intrinsic value instead of crashing', () => {
    // A 23000 CE with spot 24050 is worth at least 24050 − 23000·e^(−rT) ≈ 1164.
    const res = solveIv({ ...base, strike: 23000, type: 'CE', price: 1000 });
    expect(res).toEqual({ iv: null, status: 'BELOW_INTRINSIC', iterations: 0 });
  });

  it('marks a price above the no-arbitrage maximum', () => {
    const res = solveIv({ ...base, strike: 24000, type: 'CE', price: 25000 });
    expect(res.status).toBe('ABOVE_MAX');
    expect(res.iv).toBeNull();
  });

  it('marks a zero price (no time value at all)', () => {
    const res = solveIv({ ...base, strike: 26000, type: 'CE', price: 0 });
    expect(res.status).toBe('BELOW_INTRINSIC');
  });
});
