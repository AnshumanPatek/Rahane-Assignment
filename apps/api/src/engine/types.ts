/**
 * Shared types for the pricing and payoff engine.
 *
 * The engine is a pure TypeScript module: no NestJS, no database, no HTTP.
 * Everything here works in plain numbers (IEEE-754 doubles) and never rounds;
 * rounding happens only at the API boundary (see analysis.mapper.ts).
 */

export type Side = 'BUY' | 'SELL';
export type OptionType = 'CE' | 'PE';

/** One leg of a strategy, as the engine sees it. */
export interface Leg {
  side: Side;
  type: OptionType;
  strike: number;
  /** Number of lots, always a positive integer. Direction comes from `side`. */
  lots: number;
  /** Premium per unit paid (BUY) or received (SELL): the leg's LTP from the chain. */
  premium: number;
}

/** Why an implied volatility could not be found for a price. */
export type IvStatus =
  | 'OK'
  /** Price is below the no-arbitrage lower bound (discounted intrinsic value). */
  | 'BELOW_INTRINSIC'
  /** Price is above the no-arbitrage upper bound (S for a call, K·e^(−rT) for a put). */
  | 'ABOVE_MAX'
  /** Price is inside the bounds but the solver did not converge. */
  | 'NO_CONVERGENCE';

export interface IvResult {
  iv: number | null;
  status: IvStatus;
  iterations: number;
}

/** Greeks for ONE unit of ONE long option. */
export interface Greeks {
  /** Change in option price per ₹1 move in the underlying. */
  delta: number;
  /** Change in delta per ₹1 move in the underlying. */
  gamma: number;
  /** Change in option price per calendar day passing (negative for a long option). */
  theta: number;
  /** Change in option price per 1 point (0.01) of implied volatility. */
  vega: number;
}

export type Unlimited = 'UNLIMITED';
export const UNLIMITED: Unlimited = 'UNLIMITED';

export interface PayoffSummary {
  /**
   * Net premium for the whole position in ₹ (all lots × lot size).
   * Positive = you pay (debit), negative = you receive (credit).
   */
  netPremium: number;
  netPremiumType: 'DEBIT' | 'CREDIT' | 'ZERO';
  maxProfit: number | Unlimited;
  /** Reported as a positive number of rupees you could lose (or UNLIMITED). */
  maxLoss: number | Unlimited;
  /** Underlying prices at expiry where P&L is exactly zero, ascending. */
  breakevens: number[];
  /**
   * Ranges where the P&L is exactly zero over a whole interval (rare: e.g. two
   * identical legs that cancel). Reported separately so `breakevens` stays a list of points.
   */
  breakevenRanges: Array<[number, number]>;
  /** Expiry prices where P&L > 0, as [from, to] ranges; `to` = null means "and above". */
  profitRanges: Array<[number, number | null]>;
  /** Expiry prices where P&L < 0, same format. */
  lossRanges: Array<[number, number | null]>;
}

export interface CurvePoint {
  spot: number;
  /** P&L at expiry in ₹. */
  expiry: number;
  /** Theoretical P&L now (Black–Scholes with each leg's IV) in ₹, or null if unavailable. */
  today: number | null;
}

export interface LegAnalysis extends Leg {
  iv: number | null;
  ivStatus: IvStatus;
  /** Greeks for the whole leg: signed for side and multiplied by lots × lot size. Null if no IV. */
  greeks: Greeks | null;
}

export interface StrategyInput {
  legs: Leg[];
  spot: number;
  lotSize: number;
  snapshotTime: Date;
  /** Expiry date as 'YYYY-MM-DD'. The contract expires at 15:30 IST on this date. */
  expiry: string;
  /** Annual continuously-compounded risk-free rate, e.g. 0.065. */
  riskFreeRate: number;
  /** What-if: add this many IV points to every leg's IV for the "today" curve (e.g. +2 = +0.02). */
  ivShiftPoints?: number;
  /** What-if: move the valuation date this many calendar days forward for the "today" curve. */
  daysForward?: number;
}

export interface StrategyAnalysis {
  timeToExpiryYears: number;
  daysToExpiry: number;
  legs: LegAnalysis[];
  /** Sum of leg Greeks over legs that have an IV. */
  netGreeks: Greeks;
  /** True if every leg had an IV, so netGreeks and the today curve cover the whole strategy. */
  greeksComplete: boolean;
  payoff: PayoffSummary;
  curve: CurvePoint[];
  warnings: string[];
}

/** Thrown for inputs the engine refuses to price (e.g. snapshot at or after expiry). */
export class EngineError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EngineError';
  }
}
