/* eslint-disable */
// @ts-nocheck: verbatim third-party code, kept exactly as given (it does not pass our strict settings).
// Part B: the AI-written code from the assignment, copied verbatim (only this header
// added). It is NOT used by the app. REVIEW.md refers to the line numbers in this file.
// See ai-pnl.fixed.ts for a corrected version and ai-pnl.spec.ts for the tests.

type Fill = {
  id: string;
  symbol: string; // e.g. 'NIFTY 29DEC 24000 CE' or 'BANKNIFTY 30DEC 52000 PE'
  side: 'BUY' | 'SELL';
  lots: number;
  price: number; // premium per unit
  time: string; // from the broker API, e.g. '2026-12-01T09:20:15+05:30'
};

type Position = { symbol: string; qty: number; avgPrice: number; realised: number };

const LOT_SIZE = 75;
const BROKERAGE_PER_ORDER = 20; // rupees
const STT_RATE = 0.001; // illustrative rate on premium turnover

export function buildPositions(fills: Fill[]): Map<string, Position> {
  const positions = new Map<string, Position>();

  for (const f of fills) {
    const qty = f.lots * LOT_SIZE;
    const signed = f.side === 'BUY' ? qty : -qty;
    const pos = positions.get(f.symbol) ?? { symbol: f.symbol, qty: 0, avgPrice: 0, realised: 0 };

    if (pos.qty === 0 || Math.sign(pos.qty) === Math.sign(signed)) {
      // opening or adding to a position
      pos.avgPrice = (pos.avgPrice + f.price) / 2;
      pos.qty += signed;
    } else {
      // reducing a position
      const closing = Math.min(Math.abs(signed), Math.abs(pos.qty));
      pos.realised += (f.price - pos.avgPrice) * closing;
      pos.qty += signed;
    }
    positions.set(f.symbol, pos);
  }
  return positions;
}

export function dayPnl(fills: Fill[], ltp: Record<string, number>) {
  const positions = buildPositions(fills);
  let realised = 0;
  let unrealised = 0;
  let charges = 0;

  for (const p of positions.values()) {
    realised += p.realised;
    unrealised += (ltp[p.symbol] - p.avgPrice) * p.qty;
  }

  for (const f of fills) {
    const turnover = f.price * f.lots;
    charges += BROKERAGE_PER_ORDER;
    charges += turnover * STT_RATE;
  }

  const total = realised + unrealised - charges;
  return {
    realised: Math.round(realised),
    unrealised: Math.round(unrealised),
    charges: Math.round(charges),
    total: Math.round(total),
  };
}
