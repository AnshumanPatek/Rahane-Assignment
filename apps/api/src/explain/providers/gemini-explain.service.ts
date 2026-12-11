import { Logger } from '@nestjs/common';
import { GoogleGenAI, type Content } from '@google/genai';
import type { ExplainFacts } from '../explain-facts';
import type { Explanation, ExplainService } from '../explain.types';
import { findUnknownNumbers } from '../number-guard';
import {
  buildCorrectionPrompt,
  buildExplainUserPrompt,
  EXPLAIN_SYSTEM_PROMPT,
} from '../prompts/explain-strategy.prompt';

/**
 * Real LLM provider: Google Gemini via the official @google/genai SDK.
 *
 * Guard rails on top of the prompt:
 *  - low temperature, short output;
 *  - after the answer arrives, every number in it is checked against FACTS. If the
 *    model used a number that is not there, we ask it once to rewrite; if it still
 *    does, we return the answer with a visible warning listing the numbers.
 */
export class GeminiExplainService implements ExplainService {
  readonly provider: string;
  private readonly logger = new Logger(GeminiExplainService.name);
  private readonly ai: GoogleGenAI;

  constructor(
    apiKey: string,
    private readonly model: string,
  ) {
    this.provider = `gemini:${model}`;
    this.ai = new GoogleGenAI({ apiKey, httpOptions: { timeout: 30_000 } });
  }

  async explain(facts: ExplainFacts): Promise<Explanation> {
    const userPrompt = buildExplainUserPrompt(facts);
    const contents: Content[] = [{ role: 'user', parts: [{ text: userPrompt }] }];

    let text = await this.generate(contents);
    let unknown = findUnknownNumbers(text, userPrompt);

    if (unknown.length > 0) {
      this.logger.warn(
        `Model used numbers not in FACTS (${unknown.join(', ')}); asking it to rewrite`,
      );
      contents.push({ role: 'model', parts: [{ text }] });
      contents.push({ role: 'user', parts: [{ text: buildCorrectionPrompt(unknown) }] });
      text = await this.generate(contents);
      unknown = findUnknownNumbers(text, userPrompt);
    }

    const warnings = unknown.length
      ? [
          `The explanation mentions numbers that were not in the analysis: ${unknown.join(', ')}. Rely on the figures on this page instead.`,
        ]
      : [];
    return { provider: this.provider, text, warnings };
  }

  private async generate(contents: Content[]): Promise<string> {
    const res = await this.ai.models.generateContent({
      model: this.model,
      contents,
      config: {
        systemInstruction: EXPLAIN_SYSTEM_PROMPT,
        temperature: 0.2,
        maxOutputTokens: 2048,
      },
    });
    const text = res.text?.trim();
    if (!text) throw new Error('Gemini returned an empty response');
    return text;
  }
}
