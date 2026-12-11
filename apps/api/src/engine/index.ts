/**
 * OptionLens pricing and payoff engine: the public surface.
 * Pure TypeScript, no framework, database or HTTP code (enforced by ESLint).
 */
export * from './types';
export { yearsToExpiry, daysToExpiry, expiryInstant, DAYS_PER_YEAR } from './time';
export { normCdf, normPdf } from './normal';
export { bsPrice, bsGreeks, intrinsic, d1d2 } from './black-scholes';
export { solveIv, priceBounds } from './implied-vol';
export {
  analyzePayoff,
  expiryPnl,
  netPremium,
  findBreakevens,
  profitAndLossRanges,
} from './payoff';
export { todayPnl, buildCurve, curveGrid } from './pnl-today';
export { analyzeStrategy, MAX_LEGS } from './analyze';
