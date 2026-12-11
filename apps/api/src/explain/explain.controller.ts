import { Controller, HttpCode, Inject, Logger, Param, Post } from '@nestjs/common';
import { AnalysisService } from '../analysis/analysis.service';
import { CurrentUser, type AuthUser } from '../common/decorators/current-user.decorator';
import { buildExplainFacts } from './explain-facts';
import { EXPLAIN_SERVICE, type Explanation, type ExplainService } from './explain.types';
import { MockExplainService } from './providers/mock-explain.service';
import { PROMPT_VERSION } from './prompts/explain-strategy.prompt';

@Controller('analysis')
export class ExplainController {
  private readonly logger = new Logger(ExplainController.name);

  constructor(
    private readonly analysis: AnalysisService,
    @Inject(EXPLAIN_SERVICE) private readonly explainer: ExplainService,
    private readonly fallback: MockExplainService,
  ) {}

  /**
   * POST /analysis/:id/explain: explains a STORED result, so the model only sees
   * numbers the engine produced. `?refresh=true` is not offered: the cached
   * explanation is returned on repeat clicks to save LLM calls.
   */
  @Post(':id/explain')
  @HttpCode(200)
  async explain(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const doc = await this.analysis.getOwned(user.id, id);
    if (doc.explanation) return { ...doc.explanation, cached: true };

    const facts = buildExplainFacts(doc.result);
    let result: Explanation;
    try {
      result = await this.explainer.explain(facts);
    } catch (e) {
      // The LLM is optional: if it fails (quota, network, timeout), show the offline
      // explanation with a notice instead of an error page.
      this.logger.error(
        `Explain provider ${this.explainer.provider} failed: ${(e as Error).message}`,
      );
      const offline = await this.fallback.explain(facts);
      return {
        ...offline,
        warnings: ['The AI provider could not be reached, so this is the offline explanation.'],
        promptVersion: PROMPT_VERSION,
        cached: false,
        createdAt: new Date(),
      };
    }

    const stored = { ...result, createdAt: new Date() };
    doc.explanation = stored;
    await doc.save();
    return { ...stored, promptVersion: PROMPT_VERSION, cached: false };
  }
}
