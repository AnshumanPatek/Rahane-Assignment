import { Injectable } from '@nestjs/common';
import type { ExplainFacts } from '../explain-facts';
import type { Explanation, ExplainService } from '../explain.types';

/**
 * Offline provider used when no API key is set (and in tests). It renders the same
 * FACTS the LLM receives with a fixed template, so it can never invent a number or
 * get a direction wrong: every sentence comes from the deterministic facts builder.
 */
@Injectable()
export class MockExplainService implements ExplainService {
  readonly provider = 'mock';

  async explain(f: ExplainFacts): Promise<Explanation> {
    const legs = f.legs.map(
      (l) => `${l.action} at ${l.premium} (${l.position}; gains if ${l.gainsWhen})`,
    );
    const bet =
      `The trader holds ${legs.length} leg${legs.length > 1 ? 's' : ''} on ${f.underlying} ` +
      `(spot ${f.spot}, expiry ${f.expiry}): ${legs.join('; ')}. ` +
      `Net premium: ${f.netPremium}. ${f.profitsWhen} ` +
      (f.maxProfit === 'Unlimited'
        ? `Maximum profit is unlimited: ${f.unlimitedSide}.`
        : `Maximum profit is ${f.maxProfit}.`) +
      ` ${f.direction}`;

    const worst =
      f.maxLoss === 'Unlimited'
        ? `There is no cap on the loss: ${f.unlimitedSide}. ${f.losesWhen}`
        : `The most the position can lose at expiry is ${f.maxLoss}. ${f.losesWhen}`;
    const be = f.breakevens.length
      ? ` Breakeven${f.breakevens.length > 1 ? 's' : ''}: ${f.breakevens.join(' and ')}.`
      : '';

    const warn = f.warnings.length
      ? `\n\nSome figures are incomplete: ${f.warnings.join(' ')}`
      : '';

    const text = [
      `**What the trader is betting on**: ${bet}`,
      `**Worst case**: ${worst}${be}`,
      `**How time and volatility affect it**: ${f.time} ${f.volatility}${warn}`,
      '_Educational explanation only, not investment advice._',
    ].join('\n\n');

    return { provider: this.provider, text, warnings: [] };
  }
}
