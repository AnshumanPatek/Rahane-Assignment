import type { ExplainFacts } from './explain-facts';

export interface Explanation {
  provider: string;
  text: string;
  /** e.g. numbers the model used that were not in the facts, or a fallback notice. */
  warnings: string[];
}

/**
 * The one interface every explanation provider implements. The app talks only to this;
 * EXPLAIN_PROVIDER (mock | gemini) decides which implementation is injected.
 */
export interface ExplainService {
  readonly provider: string;
  explain(facts: ExplainFacts): Promise<Explanation>;
}

/** Injection token for the active ExplainService. */
export const EXPLAIN_SERVICE = Symbol('EXPLAIN_SERVICE');
