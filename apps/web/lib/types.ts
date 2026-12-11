/** Shapes returned by the OptionLens API (mirrors apps/api/src/analysis/analysis.types.ts). */

export type Side = 'BUY' | 'SELL';
export type OptionType = 'CE' | 'PE';
export type IvStatus = 'OK' | 'BELOW_INTRINSIC' | 'ABOVE_MAX' | 'NO_CONVERGENCE';
export type Unlimited = 'UNLIMITED';

export interface User {
  id: string;
  email: string;
}

export interface ChainRow {
  strike: number;
  type: OptionType;
  ltp: number;
  bid: number;
  ask: number;
  oi: number;
}

export interface ChainSummary {
  id: string;
  symbol: string;
  expiry: string;
  spot: number;
  lotSize: number;
  snapshotTime: string;
  rowCount: number;
  fileName?: string;
  createdAt: string;
}

export interface Chain extends ChainSummary {
  rows: ChainRow[];
}

/** A leg as the builder holds it. The premium is always the chain's LTP. */
export interface LegInput {
  side: Side;
  type: OptionType;
  strike: number;
  lots: number;
}

export interface Greeks {
  delta: number;
  gamma: number;
  theta: number;
  vega: number;
}

export interface Strategy {
  id: string;
  name: string;
  chainId: string;
  createdAt: string;
  updatedAt: string;
  legs: Array<LegInput & { premium: number }>;
}

export interface Analysis {
  id: string | null;
  strategyId: string | null;
  strategyName: string | null;
  createdAt: string;
  chain: {
    id: string;
    symbol: string;
    expiry: string;
    spot: number;
    lotSize: number;
    snapshotTime: string;
  };
  riskFreeRate: number;
  ivShiftPoints: number;
  daysForward: number;
  timeToExpiryYears: number;
  daysToExpiry: number;
  legs: Array<
    LegInput & { premium: number; iv: number | null; ivStatus: IvStatus; greeks: Greeks | null }
  >;
  netGreeks: Greeks;
  greeksComplete: boolean;
  payoff: {
    netPremium: number;
    netPremiumType: 'DEBIT' | 'CREDIT' | 'ZERO';
    maxProfit: number | Unlimited;
    maxLoss: number | Unlimited;
    breakevens: number[];
    breakevenRanges: Array<[number, number]>;
    profitRanges: Array<[number, number | null]>;
    lossRanges: Array<[number, number | null]>;
  };
  curve: Array<{ spot: number; expiry: number; today: number | null }>;
  warnings: string[];
  explanation?: Explanation | null;
}

export interface Explanation {
  provider: string;
  text: string;
  warnings: string[];
  cached?: boolean;
  createdAt: string;
}

/** The API's error body (see AllExceptionsFilter). */
export interface ApiErrorBody {
  statusCode?: number;
  message?: string;
  details?: unknown;
}

export interface CsvRowError {
  row: number;
  field?: string;
  value?: string;
  message: string;
}
