import type { Greeks, IvStatus, OptionType, Side } from '../engine';

/** The JSON the API returns for an analysis (rounded for presentation). */
export interface AnalysisResponse {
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
  legs: Array<{
    side: Side;
    type: OptionType;
    strike: number;
    lots: number;
    premium: number;
    iv: number | null;
    ivStatus: IvStatus;
    greeks: Greeks | null;
  }>;
  netGreeks: Greeks;
  greeksComplete: boolean;
  payoff: {
    netPremium: number;
    netPremiumType: 'DEBIT' | 'CREDIT' | 'ZERO';
    maxProfit: number | 'UNLIMITED';
    maxLoss: number | 'UNLIMITED';
    breakevens: number[];
    breakevenRanges: Array<[number, number]>;
    profitRanges: Array<[number, number | null]>;
    lossRanges: Array<[number, number | null]>;
  };
  curve: Array<{ spot: number; expiry: number; today: number | null }>;
  warnings: string[];
}
