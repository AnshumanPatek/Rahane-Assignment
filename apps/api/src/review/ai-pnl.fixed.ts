/**
 * Part B: a corrected version of ai-pnl.original.ts, written for REVIEW.md.
 * Not used by the app. Each fix is tagged with the bug number it addresses.
 */

export type Side = 'BUY' | 'SELL';

export interface Fill {
  id: string;
  /** Broker order id. Several fills (partial executions) can share one order. */
  orderId?: string;
  symbol: string; // e.g. 'NIFTY 29DEC 24000 CE'
  side: Side;
  lots: number;
  price: number; // premium per unit
  time: string; // ISO 8601 with offset, e.g. '2026-12-01T09:20:15+05:30'
}

export interface Position {
  symbol: string;
  /** Signed units: + long, − short. */
  qty: number;
  /** Quantity-weighted average entry price of the OPEN quantity (0 when flat). */
  avgPrice: number;
  realised: number;
}

/** Lot size per underlying. NSE revises these; they must come from config, not a constant (#7). */
export const DEFAULT_LOT_SIZES: Readonly<Record<string, number>> = { NIFTY: 65, BANKNIFTY: 30 };

export const BROKERAGE_PER_ORDER = 20;
/** Illustrative STT on options: charged on the SELL side premium only (#9). */
export const STT_RATE_SELL = 0.001;

export interface PnlOptions {
  lotSizes?: Readonly<Record<string, number>>;
  /** Positions carried in from previous days (#12). */
  opening?: Position[];
}

function lotSizeFor(symbol: string, lotSizes: Readonly<Record<string, number>>): number {
  const underlying = symbol.trim().split(/\s+/)[0] ?? '';
  const size = lotSizes[underlying];
  if (!size) throw new Error(`Unknown lot size for ${symbol}`);
  return size;
}

function timeOf(f: Fill): number {
  const t = Date.parse(f.time);
  if (Number.isNaN(t)) throw new Error(`Fill ${f.id} has an invalid time "${f.time}"`);
  return t;
}

export function buildPositions(fills: Fill[], opts: PnlOptions = {}): Map<string, Position> {
  const lotSizes = opts.lotSizes ?? DEFAULT_LOT_SIZES;
  const positions = new Map<string, Position>(
    (opts.opening ?? []).map((p) => [p.symbol, { ...p, realised: 0 }]),
  );

  // #5: process fills in execution order (parsed instants, so offsets compare correctly).
  const ordered = [...fills].sort((a, b) => timeOf(a) - timeOf(b) || a.id.localeCompare(b.id));

  for (const f of ordered) {
    const qty = f.lots * lotSizeFor(f.symbol, lotSizes);
    const signed = f.side === 'BUY' ? qty : -qty;
    const pos = positions.get(f.symbol) ?? { symbol: f.symbol, qty: 0, avgPrice: 0, realised: 0 };

    if (pos.qty === 0 || Math.sign(pos.qty) === Math.sign(signed)) {
      // #1: opening or adding: quantity-weighted average of the open quantity.
      const newQty = pos.qty + signed;
      pos.avgPrice = (pos.avgPrice * Math.abs(pos.qty) + f.price * qty) / Math.abs(newQty);
      pos.qty = newQty;
    } else {
      const closing = Math.min(qty, Math.abs(pos.qty));
      // #2: a long gains when it sells above cost; a short gains when it buys back BELOW
      // the price it sold at. Multiplying by the sign of the open position does both.
      pos.realised += (f.price - pos.avgPrice) * closing * Math.sign(pos.qty);
      pos.qty += signed;
      if (pos.qty === 0) {
        pos.avgPrice = 0; // #4: flat → no cost basis left
      } else if (Math.sign(pos.qty) === Math.sign(signed)) {
        pos.avgPrice = f.price; // #3: flipped → the new side opened at this fill's price
      }
    }
    positions.set(f.symbol, pos);
  }
  return positions;
}

export function dayPnl(
  fills: Fill[],
  ltp: Readonly<Record<string, number>>,
  opts: PnlOptions = {},
) {
  const lotSizes = opts.lotSizes ?? DEFAULT_LOT_SIZES;
  const positions = buildPositions(fills, opts);
  let realised = 0;
  let unrealised = 0;

  for (const p of positions.values()) {
    realised += p.realised;
    if (p.qty === 0) continue; // #6: a closed position needs no LTP
    const price = ltp[p.symbol];
    // #6: never let a missing price turn into NaN or silently into 0.
    if (price === undefined || !Number.isFinite(price)) {
      throw new Error(`No LTP for open position ${p.symbol}`);
    }
    unrealised += (price - p.avgPrice) * p.qty;
  }

  // #11: brokerage per ORDER, not per partial fill.
  const orders = new Set(fills.map((f) => f.orderId ?? f.id));
  let charges = orders.size * BROKERAGE_PER_ORDER;
  for (const f of fills) {
    // #8: turnover = price × lots × lot size; #9: STT only on sells.
    const turnover = f.price * f.lots * lotSizeFor(f.symbol, lotSizes);
    if (f.side === 'SELL') charges += turnover * STT_RATE_SELL;
  }
  // #10: exchange transaction charges, SEBI fees, stamp duty (buy side) and 18% GST are
  // still missing here; a real implementation needs the broker's current rate card.

  // #13: round each part to paise once and derive the total from the rounded parts, so
  // what the trader sees always adds up.
  const r2 = (v: number) => Math.round(v * 100) / 100;
  const out = { realised: r2(realised), unrealised: r2(unrealised), charges: r2(charges) };
  return { ...out, total: r2(out.realised + out.unrealised - out.charges) };
}
