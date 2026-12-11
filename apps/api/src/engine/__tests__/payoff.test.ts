import { analyzeStrategy } from '../analyze';
import { analyzePayoff, expiryPnl } from '../payoff';
import { UNLIMITED, type Leg } from '../types';

const LOT = 65; // NIFTY lot size since Jan 2026 (was 75), used in every hand calculation below

const leg = (
  side: Leg['side'],
  type: Leg['type'],
  strike: number,
  premium: number,
  lots = 1,
): Leg => ({
  side,
  type,
  strike,
  premium,
  lots,
});

describe('iron condor (hand-calculated)', () => {
  // +23500 PE @ 40, −23700 PE @ 80, −24300 CE @ 75, +24500 CE @ 35, 1 lot of 65
  //
  // Net premium per unit = −40 + 80 + 75 − 35 = 80 received (a credit).
  // Max profit: spot between 23700 and 24300, all options expire worthless → keep 80
  //   → 80 × 65 = ₹5,200.
  // Max loss: each wing is 200 wide; lose 200 on one wing, keep the 80 credit → 120
  //   → 120 × 65 = ₹7,800 (same on both sides because both wings are 200 wide).
  // Breakevens: short put strike − credit = 23700 − 80 = 23620;
  //             short call strike + credit = 24300 + 80 = 24380.
  const condor = [
    leg('BUY', 'PE', 23500, 40),
    leg('SELL', 'PE', 23700, 80),
    leg('SELL', 'CE', 24300, 75),
    leg('BUY', 'CE', 24500, 35),
  ];

  it('has the exact max profit, max loss and both breakevens', () => {
    const p = analyzePayoff(condor, LOT);
    expect(p.netPremium).toBe(-5200);
    expect(p.netPremiumType).toBe('CREDIT');
    expect(p.maxProfit).toBe(5200);
    expect(p.maxLoss).toBe(7800);
    expect(p.breakevens).toEqual([23620, 24380]);
    expect(p.breakevenRanges).toEqual([]);
    expect(p.profitRanges).toEqual([[23620, 24380]]);
    expect(p.lossRanges).toEqual([
      [0, 23620],
      [24380, null],
    ]);
  });

  it('gives zero P&L exactly at the breakevens', () => {
    expect(expiryPnl(condor, 23620, LOT)).toBeCloseTo(0, 9);
    expect(expiryPnl(condor, 24380, LOT)).toBeCloseTo(0, 9);
  });

  it('scales linearly with lots', () => {
    const twoLots = condor.map((l) => ({ ...l, lots: 2 }));
    const p = analyzePayoff(twoLots, LOT);
    expect(p.maxProfit).toBe(10400);
    expect(p.maxLoss).toBe(15600);
    expect(p.breakevens).toEqual([23620, 24380]);
  });
});

describe('short straddle (hand-calculated)', () => {
  // −24000 CE @ 200, −24000 PE @ 180, 1 lot of 65. Credit = 380 per unit.
  // Max profit: spot exactly 24000 at expiry, both expire worthless → 380 × 65 = ₹24,700.
  // Above 24000 the short call loses ₹65 for every ₹1 rise with nothing to cap it → UNLIMITED.
  // Breakevens: 24000 ± 380 = 23620 and 24380.
  const straddle = [leg('SELL', 'CE', 24000, 200), leg('SELL', 'PE', 24000, 180)];

  it('shows unlimited loss', () => {
    const p = analyzePayoff(straddle, LOT);
    expect(p.maxLoss).toBe(UNLIMITED);
    expect(p.maxProfit).toBe(24700);
    expect(p.breakevens).toEqual([23620, 24380]);
  });

  it('the long straddle is the mirror image: unlimited profit, loss capped at the premium', () => {
    const long = straddle.map((l) => ({ ...l, side: 'BUY' as const }));
    const p = analyzePayoff(long, LOT);
    expect(p.maxProfit).toBe(UNLIMITED);
    expect(p.maxLoss).toBe(24700);
    expect(p.breakevens).toEqual([23620, 24380]);
  });
});

describe('bull call spread (the README hand calculation)', () => {
  // +24000 CE @ 210, −24200 CE @ 120, 1 lot of 65.
  // Net premium = 210 − 120 = 90 paid (debit) → ₹5,850.
  // Max profit = spread width − debit = 200 − 90 = 110 → ₹7,150 (spot ≥ 24200).
  // Max loss = debit = 90 → ₹5,850 (spot ≤ 24000).
  // Breakeven = lower strike + debit = 24090.
  it('matches the hand calculation', () => {
    const p = analyzePayoff([leg('BUY', 'CE', 24000, 210), leg('SELL', 'CE', 24200, 120)], LOT);
    expect(p.netPremium).toBe(5850);
    expect(p.netPremiumType).toBe('DEBIT');
    expect(p.maxProfit).toBe(7150);
    expect(p.maxLoss).toBe(5850);
    expect(p.breakevens).toEqual([24090]);
  });
});

describe('README "How the engine works" example: bull call spread on the sample chain', () => {
  // sample-data/nifty-2026-12-29.csv, spot 26,080.45, lot 65:
  //   BUY 26100 CE @ 302.40, SELL 26300 CE @ 202.80
  // Net debit   = 302.40 − 202.80 = 99.60 per unit  → 99.60 × 65 = ₹6,474
  // Max profit  = (26300 − 26100) − 99.60 = 100.40  → 100.40 × 65 = ₹6,526 (spot ≥ 26300)
  // Max loss    = the debit                          → ₹6,474 (spot ≤ 26100)
  // Breakeven   = 26100 + 99.60 = 26,199.60
  it('matches the hand calculation in the README', () => {
    const p = analyzePayoff([leg('BUY', 'CE', 26100, 302.4), leg('SELL', 'CE', 26300, 202.8)], LOT);
    expect(p.netPremium).toBeCloseTo(6474, 9);
    expect(p.maxProfit).toBeCloseTo(6526, 9);
    expect(p.maxLoss).toBeCloseTo(6474, 9);
    expect(p.breakevens).toHaveLength(1);
    expect(p.breakevens[0]).toBeCloseTo(26199.6, 9);
  });
});

describe('edge cases', () => {
  it('a naked short put has a large but LIMITED loss: the index cannot fall below 0', () => {
    // −24000 PE @ 150: worst case spot = 0 → lose (24000 − 150) × 65 = ₹1,550,250.
    const p = analyzePayoff([leg('SELL', 'PE', 24000, 150)], LOT);
    expect(p.maxLoss).toBe(1550250);
    expect(p.maxProfit).toBe(9750);
    expect(p.breakevens).toEqual([23850]);
  });

  it('a naked long call has unlimited profit and one breakeven', () => {
    const p = analyzePayoff([leg('BUY', 'CE', 24000, 150)], LOT);
    expect(p.maxProfit).toBe(UNLIMITED);
    expect(p.maxLoss).toBe(9750);
    expect(p.breakevens).toEqual([24150]);
  });

  it('a position that exactly cancels reports a breakeven range, not points', () => {
    const p = analyzePayoff([leg('BUY', 'CE', 24000, 100), leg('SELL', 'CE', 24000, 100)], LOT);
    expect(p.maxProfit).toBe(0);
    expect(p.maxLoss).toBe(0);
    expect(p.breakevenRanges.length).toBeGreaterThan(0);
  });
});

describe('analyzeStrategy: Greeks signs and missing IV', () => {
  const base = {
    spot: 24050,
    lotSize: LOT,
    snapshotTime: new Date('2026-12-11T10:30:00+05:30'),
    expiry: '2026-12-29',
    riskFreeRate: 0.065,
  };

  it('a sold call has negative delta, gamma and vega and positive theta, scaled by lots × lot size', () => {
    const res = analyzeStrategy({ ...base, legs: [leg('SELL', 'CE', 24200, 150, 2)] });
    const g = res.legs[0]!.greeks!;
    expect(g.delta).toBeLessThan(0);
    expect(g.gamma).toBeLessThan(0);
    expect(g.vega).toBeLessThan(0);
    expect(g.theta).toBeGreaterThan(0);

    const bought = analyzeStrategy({ ...base, legs: [leg('BUY', 'CE', 24200, 150, 1)] });
    // Two sold lots = −2 × one bought lot.
    expect(g.delta).toBeCloseTo(-2 * bought.legs[0]!.greeks!.delta, 9);
  });

  it('net Greeks are the sum of the leg Greeks', () => {
    const res = analyzeStrategy({
      ...base,
      legs: [leg('BUY', 'CE', 24000, 260), leg('SELL', 'CE', 24200, 160)],
    });
    const sum = res.legs.reduce((s, l) => s + l.greeks!.delta, 0);
    expect(res.netGreeks.delta).toBeCloseTo(sum, 12);
    expect(res.greeksComplete).toBe(true);
    expect(res.curve.every((pt) => pt.today !== null)).toBe(true);
  });

  it('marks a leg priced below intrinsic instead of crashing, and hides the today curve', () => {
    const res = analyzeStrategy({
      ...base,
      legs: [leg('BUY', 'CE', 23000, 900), leg('SELL', 'CE', 24200, 160)],
    });
    expect(res.legs[0]!.ivStatus).toBe('BELOW_INTRINSIC');
    expect(res.legs[0]!.greeks).toBeNull();
    expect(res.legs[1]!.ivStatus).toBe('OK');
    expect(res.greeksComplete).toBe(false);
    expect(res.curve.every((pt) => pt.today === null)).toBe(true);
    expect(res.warnings.length).toBeGreaterThan(0);
    // The expiry payoff does not need IV and is still exact.
    expect(res.payoff.maxLoss).not.toBe(UNLIMITED);
  });

  it('the today curve converges to the expiry payoff as days pass', () => {
    const legs = [leg('BUY', 'CE', 24000, 260), leg('SELL', 'CE', 24200, 160)];
    const now = analyzeStrategy({ ...base, legs });
    // ~1.4 minutes before expiry. Right at a strike there is still a little time value
    // (it shrinks like √T), so compare only points at least ₹50 away from a strike.
    const late = analyzeStrategy({ ...base, legs, daysForward: now.daysToExpiry - 0.001 });
    const awayFromStrikes = late.curve.filter((pt) =>
      legs.every((l) => Math.abs(pt.spot - l.strike) >= 50),
    );
    expect(awayFromStrikes.length).toBeGreaterThan(100);
    for (const pt of awayFromStrikes) expect(pt.today!).toBeCloseTo(pt.expiry, 0);
  });

  it('rejects a snapshot at expiry', () => {
    expect(() =>
      analyzeStrategy({
        ...base,
        snapshotTime: new Date('2026-12-29T15:30:00+05:30'),
        legs: [leg('BUY', 'CE', 24000, 100)],
      }),
    ).toThrow(/at or after expiry/);
  });
});
