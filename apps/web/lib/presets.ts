import type { ChainRow, LegInput } from './types';

/**
 * Strategy presets, built from the strikes that actually exist in the chain.
 * "ATM" = the strike closest to spot. Distances are in index points and snap to the
 * nearest available strike, so presets work for any strike spacing.
 */
export type PresetId = 'long-straddle' | 'bull-call-spread' | 'iron-condor';

export const PRESETS: Array<{ id: PresetId; label: string; description: string }> = [
  {
    id: 'long-straddle',
    label: 'Long straddle',
    description: 'Buy the ATM call and the ATM put: profits from a big move either way.',
  },
  {
    id: 'bull-call-spread',
    label: 'Bull call spread',
    description: 'Buy the ATM call, sell a call ~200 points higher: a capped bet on a rise.',
  },
  {
    id: 'iron-condor',
    label: 'Iron condor',
    description:
      'Sell an OTM put and call ~250 points away, buy wings ~200 points further out: profits if the index stays in a range.',
  },
];

function nearestStrike(strikes: number[], target: number): number {
  return strikes.reduce((best, k) => (Math.abs(k - target) < Math.abs(best - target) ? k : best));
}

export function buildPreset(id: PresetId, rows: ChainRow[], spot: number): LegInput[] {
  const strikesFor = (type: 'CE' | 'PE') =>
    [...new Set(rows.filter((r) => r.type === type).map((r) => r.strike))].sort((a, b) => a - b);
  const calls = strikesFor('CE');
  const puts = strikesFor('PE');
  if (calls.length === 0 || puts.length === 0)
    throw new Error('The chain needs both calls and puts');

  const atmCall = nearestStrike(calls, spot);
  const atmPut = nearestStrike(puts, spot);

  switch (id) {
    case 'long-straddle': {
      // Both legs at the same strike: the ATM strike that exists for calls and puts.
      const common = calls.filter((k) => puts.includes(k));
      const atm = common.length ? nearestStrike(common, spot) : atmCall;
      return [
        { side: 'BUY', type: 'CE', strike: atm, lots: 1 },
        { side: 'BUY', type: 'PE', strike: atm, lots: 1 },
      ];
    }
    case 'bull-call-spread': {
      const upper = nearestStrike(calls.filter((k) => k > atmCall).concat(atmCall), atmCall + 200);
      return [
        { side: 'BUY', type: 'CE', strike: atmCall, lots: 1 },
        { side: 'SELL', type: 'CE', strike: upper === atmCall ? calls.at(-1)! : upper, lots: 1 },
      ];
    }
    case 'iron-condor': {
      const shortPut = nearestStrike(puts, atmPut - 250);
      const longPut = nearestStrike(
        puts.filter((k) => k < shortPut).concat(puts[0]!),
        shortPut - 200,
      );
      const shortCall = nearestStrike(calls, atmCall + 250);
      const longCall = nearestStrike(
        calls.filter((k) => k > shortCall).concat(calls.at(-1)!),
        shortCall + 200,
      );
      return [
        { side: 'BUY', type: 'PE', strike: longPut, lots: 1 },
        { side: 'SELL', type: 'PE', strike: shortPut, lots: 1 },
        { side: 'SELL', type: 'CE', strike: shortCall, lots: 1 },
        { side: 'BUY', type: 'CE', strike: longCall, lots: 1 },
      ];
    }
  }
}
