import { round } from '../common/utils/round';
import type { Greeks, StrategyAnalysis } from '../engine';
import type { AnalysisResponse } from './analysis.types';

/**
 * The only place numbers are rounded. The engine works in full double precision;
 * we round once on the way out so the UI, the stored snapshot and the LLM all see
 * the same values:
 *   ₹ amounts and prices: 2 dp     IV: 6 dp as a fraction (0.123456 = 12.3456%)
 *   delta: 4 dp   gamma: 6 dp   theta, vega (₹): 2 dp
 */
export function roundGreeks(g: Greeks): Greeks {
  return {
    delta: round(g.delta, 4),
    gamma: round(g.gamma, 6),
    theta: round(g.theta, 2),
    vega: round(g.vega, 2),
  };
}

const money = (v: number) => round(v, 2);
const moneyOrUnlimited = (v: number | 'UNLIMITED') => (v === 'UNLIMITED' ? v : money(v));

export function toAnalysisResponse(
  a: StrategyAnalysis,
  ctx: Pick<AnalysisResponse, 'chain' | 'riskFreeRate' | 'ivShiftPoints' | 'daysForward'> & {
    strategyId?: string | null;
    strategyName?: string | null;
  },
): AnalysisResponse {
  return {
    id: null,
    strategyId: ctx.strategyId ?? null,
    strategyName: ctx.strategyName ?? null,
    createdAt: new Date().toISOString(),
    chain: ctx.chain,
    riskFreeRate: ctx.riskFreeRate,
    ivShiftPoints: ctx.ivShiftPoints,
    daysForward: ctx.daysForward,
    timeToExpiryYears: round(a.timeToExpiryYears, 8),
    daysToExpiry: round(a.daysToExpiry, 4),
    legs: a.legs.map((l) => ({
      side: l.side,
      type: l.type,
      strike: l.strike,
      lots: l.lots,
      premium: money(l.premium),
      iv: l.iv === null ? null : round(l.iv, 6),
      ivStatus: l.ivStatus,
      greeks: l.greeks ? roundGreeks(l.greeks) : null,
    })),
    netGreeks: roundGreeks(a.netGreeks),
    greeksComplete: a.greeksComplete,
    payoff: {
      netPremium: money(a.payoff.netPremium),
      netPremiumType: a.payoff.netPremiumType,
      maxProfit: moneyOrUnlimited(a.payoff.maxProfit),
      maxLoss: moneyOrUnlimited(a.payoff.maxLoss),
      breakevens: a.payoff.breakevens.map(money),
      breakevenRanges: a.payoff.breakevenRanges.map(([x, y]) => [money(x), money(y)]),
      profitRanges: a.payoff.profitRanges.map(([x, y]) => [money(x), y === null ? null : money(y)]),
      lossRanges: a.payoff.lossRanges.map(([x, y]) => [money(x), y === null ? null : money(y)]),
    },
    curve: a.curve.map((p) => ({
      spot: money(p.spot),
      expiry: money(p.expiry),
      today: p.today === null ? null : money(p.today),
    })),
    warnings: a.warnings,
  };
}
