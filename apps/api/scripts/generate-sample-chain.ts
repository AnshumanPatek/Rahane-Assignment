/**
 * Generates sample-data/nifty-2026-12-29.csv: a realistic, reproducible NIFTY chain.
 *
 *   npm run sample:generate --workspace apps/api
 *
 * Prices come from our own Black–Scholes with a gentle volatility skew (lower strikes
 * have higher IV, as in real index options), so the IVs the app recovers on upload are
 * known in advance. One row is deliberately stale (priced below intrinsic value) to
 * show how the engine marks a leg with no IV instead of crashing.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { bsPrice } from '../src/engine/black-scholes';
import { yearsToExpiry } from '../src/engine/time';

export const SAMPLE = {
  symbol: 'NIFTY',
  expiry: '2026-12-29', // a Tuesday: NIFTY weekly/monthly options expire on Tuesdays
  spot: 26080.45,
  lotSize: 65, // NIFTY lot size since January 2026
  snapshotTime: '2026-12-11T10:30:00+05:30',
  riskFreeRate: 0.065,
};

const TICK = 0.05;
const toTick = (x: number) => Math.max(TICK, Math.round(x / TICK) * TICK);
const fmt = (x: number) => toTick(x).toFixed(2);

/** IV smile/skew: σ(K) = 11.5% − 0.30·m + 4·m², with m = ln(K / forward). */
function volFor(strike: number, forward: number): number {
  const m = Math.log(strike / forward);
  return 0.115 - 0.3 * m + 4 * m * m;
}

/** Small deterministic PRNG so open interest looks varied but is reproducible. */
function lcg(seed: number) {
  let s = seed;
  return () => (s = (s * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32;
}

function main() {
  const t = yearsToExpiry(new Date(SAMPLE.snapshotTime), SAMPLE.expiry);
  const forward = SAMPLE.spot * Math.exp(SAMPLE.riskFreeRate * t);
  const rand = lcg(42);
  const lines = ['symbol,expiry,strike,type,ltp,bid,ask,oi'];

  for (let strike = 25000; strike <= 27100; strike += 50) {
    for (const type of ['CE', 'PE'] as const) {
      const sigma = volFor(strike, forward);
      let ltp = bsPrice(type, { spot: SAMPLE.spot, strike, t, r: SAMPLE.riskFreeRate, sigma });
      // Deliberately stale quote: deep ITM 25000 CE trades below its intrinsic value.
      if (strike === 25000 && type === 'CE') ltp = SAMPLE.spot - strike - 40;

      const halfSpread = Math.max(TICK, ltp * 0.002);
      const bid = Math.max(0, ltp - halfSpread);
      const ask = ltp + halfSpread;
      const distance = Math.abs(strike - SAMPLE.spot) / 50;
      const oi = Math.round(((2_000_000 / (1 + distance * 0.35)) * (0.6 + 0.8 * rand())) / 65) * 65;
      lines.push(
        [
          SAMPLE.symbol,
          SAMPLE.expiry,
          strike,
          type,
          fmt(ltp),
          bid < TICK ? '0.00' : fmt(bid),
          fmt(ask),
          oi,
        ].join(','),
      );
    }
  }

  const out = join(__dirname, '..', '..', '..', 'sample-data', 'nifty-2026-12-29.csv');
  writeFileSync(out, lines.join('\n') + '\n');
  console.log(`Wrote ${lines.length - 1} rows to ${out} (T = ${t.toFixed(6)} years)`);
}

main();
