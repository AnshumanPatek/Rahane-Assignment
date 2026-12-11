/**
 * Part B tests. The first block is the unit test REVIEW.md asks for: it catches the
 * most dangerous bug (the average-price formula). It runs against the fixed code
 * normally, and against the original with `test.failing`, which PASSES only if the
 * assertions fail, proving the test catches the bug.
 */
import * as original from './ai-pnl.original';
import * as fixed from './ai-pnl.fixed';

const T = (hhmm: string) => `2026-12-01T${hhmm}:00+05:30`;
const SYM = 'NIFTY 29DEC 24000 CE';

type Impl = {
  lot: number;
  dayPnl: typeof fixed.dayPnl;
  buildPositions: typeof fixed.buildPositions;
};
const FIXED: Impl = { lot: 65, dayPnl: fixed.dayPnl, buildPositions: fixed.buildPositions };
const ORIGINAL: Impl = {
  lot: 75,
  dayPnl: original.dayPnl,
  buildPositions: original.buildPositions,
};

/** Bug #1: average price. Buy at 100 with LTP still 100 → no profit or loss. */
function averagePriceTest({ lot, dayPnl, buildPositions }: Impl) {
  const buy100 = {
    id: '1',
    symbol: SYM,
    side: 'BUY' as const,
    lots: 1,
    price: 100,
    time: T('09:20'),
  };
  expect(dayPnl([buy100], { [SYM]: 100 }).unrealised).toBe(0); // original: (100 − 50) × 75 = +3,750

  // Add 3 lots at 200: average = (1×100 + 3×200) / 4 = 175, not (50 + 200) / 2 = 125.
  const buy200 = { ...buy100, id: '2', lots: 3, price: 200, time: T('09:25') };
  const pos = buildPositions([buy100, buy200]).get(SYM)!;
  expect(pos.qty).toBe(4 * lot);
  expect(pos.avgPrice).toBe(175);
}

describe('Part B, most dangerous bug: average price', () => {
  it('fixed code: cost basis is the quantity-weighted average', () => averagePriceTest(FIXED));
  test.failing('original AI code fails this test (shows a phantom profit)', () =>
    averagePriceTest(ORIGINAL),
  );
});

describe('Part B: other bugs, checked against the fixed code', () => {
  it('#2 a short bought back higher is a LOSS', () => {
    const fills: fixed.Fill[] = [
      { id: '1', symbol: SYM, side: 'SELL', lots: 1, price: 100, time: T('09:20') },
      { id: '2', symbol: SYM, side: 'BUY', lots: 1, price: 150, time: T('10:00') },
    ];
    expect(fixed.dayPnl(fills, {}).realised).toBe(-50 * 65);
    // The original reports this losing trade as +₹3,750 (with its avg of 50, even +₹7,500).
    expect(original.dayPnl(fills as never, {}).realised).toBeGreaterThan(0);
  });

  it('#3 flipping from long to short opens the new side at the fill price', () => {
    const fills: fixed.Fill[] = [
      { id: '1', symbol: SYM, side: 'BUY', lots: 1, price: 100, time: T('09:20') },
      { id: '2', symbol: SYM, side: 'SELL', lots: 3, price: 120, time: T('09:30') },
    ];
    const p = fixed.buildPositions(fills).get(SYM)!;
    expect(p.realised).toBe(20 * 65);
    expect(p.qty).toBe(-2 * 65);
    expect(p.avgPrice).toBe(120);
  });

  it('#5 fills are processed in time order, whatever order the broker sends them', () => {
    const buy = {
      id: '1',
      symbol: SYM,
      side: 'BUY' as const,
      lots: 1,
      price: 100,
      time: T('09:20'),
    };
    const sell = {
      id: '2',
      symbol: SYM,
      side: 'SELL' as const,
      lots: 1,
      price: 130,
      time: '2026-12-01T04:30:00Z',
    }; // 10:00 IST
    expect(fixed.dayPnl([sell, buy], {}).realised).toBe(30 * 65);
  });

  it('#6 a missing LTP for an open position is an error, not NaN', () => {
    const buy = {
      id: '1',
      symbol: SYM,
      side: 'BUY' as const,
      lots: 1,
      price: 100,
      time: T('09:20'),
    };
    expect(Number.isNaN(original.dayPnl([buy] as never, {}).total)).toBe(true);
    expect(() => fixed.dayPnl([buy], {})).toThrow(/No LTP/);
  });

  it('#8 #9 #11 charges: lot size in turnover, STT on sells only, brokerage per order', () => {
    const fills: fixed.Fill[] = [
      { id: 'a', orderId: 'o1', symbol: SYM, side: 'BUY', lots: 1, price: 100, time: T('09:20') },
      { id: 'b', orderId: 'o1', symbol: SYM, side: 'BUY', lots: 1, price: 100, time: T('09:20') },
      { id: 'c', orderId: 'o2', symbol: SYM, side: 'SELL', lots: 2, price: 110, time: T('10:00') },
    ];
    // 2 orders × ₹20 + STT 0.1% × (110 × 2 × 65) = 40 + 14.30
    expect(fixed.dayPnl(fills, {}).charges).toBe(54.3);
  });

  it('#13 the parts always add up to the total', () => {
    const fills: fixed.Fill[] = [
      { id: '1', symbol: SYM, side: 'BUY', lots: 1, price: 100.37, time: T('09:20') },
      { id: '2', symbol: SYM, side: 'SELL', lots: 1, price: 101.11, time: T('09:40') },
    ];
    const r = fixed.dayPnl(fills, {});
    expect(r.total).toBeCloseTo(r.realised + r.unrealised - r.charges, 10);
  });
});
