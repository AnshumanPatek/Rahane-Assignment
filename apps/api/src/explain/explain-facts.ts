import type { AnalysisResponse } from '../analysis/analysis.types';

/**
 * Builds the FACTS object sent to the LLM from a stored analysis.
 *
 * Three rules keep the model honest:
 *  1. Every number is pre-formatted here (₹ with Indian grouping, % with 2 dp) so the
 *     model only ever copies, never calculates or rounds.
 *  2. The direction of each leg is spelled out in words ("short call: gains if NIFTY
 *     stays below 24,300"), so the model does not have to infer it from BUY/SELL.
 *  3. Greeks come with a precomputed plain-English meaning and sign.
 * The mock provider renders these same facts with a template.
 */

export interface ExplainFacts {
  underlying: string;
  spot: string;
  expiry: string;
  daysToExpiry: string;
  lotSize: number;
  legs: Array<{
    action: string;
    position: string;
    premium: string;
    gainsWhen: string;
    impliedVolatility: string;
  }>;
  netPremium: string;
  maxProfit: string;
  maxLoss: string;
  unlimitedSide: string | null;
  breakevens: string[];
  profitsWhen: string;
  losesWhen: string;
  time: string;
  volatility: string;
  direction: string;
  warnings: string[];
}

const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 0 });
const inr2 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
/** ₹ with Indian digit grouping; paise shown only when there are any (₹5,200 / ₹202.80). */
export const rupees = (v: number) =>
  `₹${(Number.isInteger(Math.abs(v)) ? inr : inr2).format(Math.abs(v))}`;
/** Index level: whole numbers stay whole (26,300); others keep 2 decimals (26,468.80). */
const level = (v: number) => (Number.isInteger(v) ? inr : inr2).format(v);

function rangesToText(symbol: string, ranges: Array<[number, number | null]>): string {
  if (ranges.length === 0) return 'at no expiry price';
  return ranges
    .map(([lo, hi]) => {
      if (hi === null) return lo === 0 ? 'at any expiry price' : `above ${level(lo)}`;
      if (lo === 0) return `below ${level(hi)}`;
      return `between ${level(lo)} and ${level(hi)}`;
    })
    .map((t) => `${symbol} settles ${t}`)
    .join(', or ');
}

export function buildExplainFacts(r: AnalysisResponse): ExplainFacts {
  const sym = r.chain.symbol;
  const qty = (lots: number) =>
    `${lots} lot${lots > 1 ? 's' : ''} (${lots * r.chain.lotSize} units)`;

  const legs = r.legs.map((l) => {
    const kind = l.type === 'CE' ? 'call' : 'put';
    const long = l.side === 'BUY';
    const k = level(l.strike);
    const gainsWhen =
      l.type === 'CE'
        ? long
          ? `${sym} rises above ${k}`
          : `${sym} stays below ${k}, so the sold call loses value`
        : long
          ? `${sym} falls below ${k}`
          : `${sym} stays above ${k}, so the sold put loses value`;
    return {
      action: `${long ? 'BUY' : 'SELL'} ${qty(l.lots)} of the ${k} ${kind}`,
      position: long
        ? `long ${kind}: paid the premium, has the right but no obligation`
        : `short ${kind}: received the premium, has the obligation if exercised`,
      premium: `${rupees(l.premium)} per unit`,
      gainsWhen,
      impliedVolatility: l.iv === null ? 'not available' : `${(l.iv * 100).toFixed(2)}%`,
    };
  });

  const p = r.payoff;
  const unlimitedSide =
    p.maxProfit === 'UNLIMITED'
      ? `profit has no upper limit if ${sym} keeps rising`
      : p.maxLoss === 'UNLIMITED'
        ? `loss has no upper limit if ${sym} keeps rising`
        : null;

  const g = r.netGreeks;
  const time =
    g.theta > 0
      ? `If nothing else changes, the position gains about ${rupees(g.theta)} per day as time passes (time decay works for it).`
      : g.theta < 0
        ? `If nothing else changes, the position loses about ${rupees(g.theta)} per day as time passes (time decay works against it).`
        : 'Time passing has almost no effect right now.';
  const volatility =
    g.vega > 0
      ? `A 1-point rise in implied volatility adds about ${rupees(g.vega)}; a 1-point fall costs about the same.`
      : g.vega < 0
        ? `A 1-point rise in implied volatility costs about ${rupees(g.vega)}; a 1-point fall adds about the same.`
        : 'Changes in implied volatility have almost no effect right now.';
  const direction =
    Math.abs(g.delta) < 0.5
      ? `Right now the position is close to neutral to small moves in ${sym}.`
      : g.delta > 0
        ? `Right now the position gains about ${rupees(g.delta)} for each ₹1 rise in ${sym}.`
        : `Right now the position loses about ${rupees(g.delta)} for each ₹1 rise in ${sym}.`;

  return {
    underlying: sym,
    spot: level(r.chain.spot),
    expiry: `${r.chain.expiry} at 15:30 IST`,
    daysToExpiry: r.daysToExpiry.toFixed(1),
    lotSize: r.chain.lotSize,
    legs,
    netPremium:
      p.netPremiumType === 'DEBIT'
        ? `${rupees(p.netPremium)} paid (net debit)`
        : p.netPremiumType === 'CREDIT'
          ? `${rupees(p.netPremium)} received (net credit)`
          : '₹0 (premiums cancel out)',
    maxProfit: p.maxProfit === 'UNLIMITED' ? 'Unlimited' : rupees(p.maxProfit),
    maxLoss: p.maxLoss === 'UNLIMITED' ? 'Unlimited' : rupees(p.maxLoss),
    unlimitedSide,
    breakevens: p.breakevens.map(level),
    profitsWhen: `Profit at expiry if ${rangesToText(sym, p.profitRanges)}.`,
    losesWhen: `Loss at expiry if ${rangesToText(sym, p.lossRanges)}.`,
    time,
    volatility,
    direction,
    warnings: r.warnings,
  };
}
