import { bsGreeks } from './black-scholes';
import { solveIv } from './implied-vol';
import { analyzePayoff, legQuantity, sideSign } from './payoff';
import { buildCurve, type PricedLeg } from './pnl-today';
import { DAYS_PER_YEAR, yearsToExpiry } from './time';
import {
  EngineError,
  type Greeks,
  type IvStatus,
  type LegAnalysis,
  type StrategyAnalysis,
  type StrategyInput,
} from './types';

export const MAX_LEGS = 4;

const IV_STATUS_TEXT: Record<Exclude<IvStatus, 'OK'>, string> = {
  BELOW_INTRINSIC: 'its price is at or below the no-arbitrage minimum (discounted intrinsic value)',
  ABOVE_MAX: 'its price is above the no-arbitrage maximum',
  NO_CONVERGENCE: 'the IV solver did not converge',
};

/**
 * The full analysis of a strategy: IV and Greeks per leg, net Greeks, exact payoff
 * summary and the chart curves. This is the engine's single entry point.
 */
export function analyzeStrategy(input: StrategyInput): StrategyAnalysis {
  validateInput(input);
  const { legs, spot, lotSize, riskFreeRate: r } = input;
  const t = yearsToExpiry(input.snapshotTime, input.expiry);
  const daysToExpiry = t * DAYS_PER_YEAR;
  const daysForward = input.daysForward ?? 0;
  if (daysForward < 0 || daysForward >= daysToExpiry) {
    throw new EngineError(
      `daysForward must be between 0 and ${daysToExpiry.toFixed(2)} (days to expiry), got ${daysForward}`,
    );
  }

  const warnings: string[] = [];
  const analysed: LegAnalysis[] = legs.map((leg, i) => {
    const iv = solveIv({ price: leg.premium, spot, strike: leg.strike, t, r, type: leg.type });
    if (iv.iv === null) {
      warnings.push(
        `Leg ${i + 1} (${leg.side} ${leg.strike} ${leg.type} @ ${leg.premium}): no implied volatility, ` +
          `${IV_STATUS_TEXT[iv.status as Exclude<IvStatus, 'OK'>]}. Its Greeks are excluded.`,
      );
      return { ...leg, iv: null, ivStatus: iv.status, greeks: null };
    }
    // Greeks of one long unit, flipped for a sold leg and scaled to the position size.
    const unit = bsGreeks(leg.type, { spot, strike: leg.strike, t, r, sigma: iv.iv });
    const scale = sideSign(leg) * legQuantity(leg, lotSize);
    return { ...leg, iv: iv.iv, ivStatus: 'OK', greeks: scaleGreeks(unit, scale) };
  });

  const netGreeks = analysed.reduce<Greeks>(
    (sum, l) => (l.greeks ? addGreeks(sum, l.greeks) : sum),
    { delta: 0, gamma: 0, theta: 0, vega: 0 },
  );
  const greeksComplete = analysed.every((l) => l.iv !== null);
  if (!greeksComplete) {
    warnings.push(
      'Net Greeks and the "P&L today" curve cover only legs with an IV, so the curve is hidden.',
    );
  }

  const payoff = analyzePayoff(legs, lotSize);
  const pricedLegs: PricedLeg[] | null = greeksComplete
    ? analysed.map((l) => ({ ...l, iv: l.iv as number }))
    : null;
  const curve = buildCurve(
    legs,
    pricedLegs,
    { spot, lotSize, mustInclude: payoff.breakevens },
    { t, r, ivShiftPoints: input.ivShiftPoints ?? 0, daysForward },
  );

  return {
    timeToExpiryYears: t,
    daysToExpiry,
    legs: analysed,
    netGreeks,
    greeksComplete,
    payoff,
    curve,
    warnings,
  };
}

function validateInput(input: StrategyInput): void {
  const { legs, spot, lotSize, riskFreeRate } = input;
  if (legs.length < 1 || legs.length > MAX_LEGS) {
    throw new EngineError(`A strategy needs 1 to ${MAX_LEGS} legs, got ${legs.length}`);
  }
  if (!(spot > 0)) throw new EngineError('Spot must be positive');
  if (!Number.isInteger(lotSize) || lotSize <= 0) {
    throw new EngineError('Lot size must be a positive integer');
  }
  if (!Number.isFinite(riskFreeRate)) throw new EngineError('Risk-free rate must be a number');
  legs.forEach((leg, i) => {
    if (!Number.isInteger(leg.lots) || leg.lots <= 0) {
      throw new EngineError(`Leg ${i + 1}: lots must be a positive integer`);
    }
    if (!(leg.strike > 0)) throw new EngineError(`Leg ${i + 1}: strike must be positive`);
    if (!(leg.premium >= 0)) throw new EngineError(`Leg ${i + 1}: premium cannot be negative`);
  });
}

function scaleGreeks(g: Greeks, k: number): Greeks {
  return { delta: g.delta * k, gamma: g.gamma * k, theta: g.theta * k, vega: g.vega * k };
}

function addGreeks(a: Greeks, b: Greeks): Greeks {
  return {
    delta: a.delta + b.delta,
    gamma: a.gamma + b.gamma,
    theta: a.theta + b.theta,
    vega: a.vega + b.vega,
  };
}
