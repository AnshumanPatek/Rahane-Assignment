import { Logger, Module } from '@nestjs/common';
import { AnalysisModule } from '../analysis/analysis.module';
import { AppConfig } from '../config/app-config.service';
import { ExplainController } from './explain.controller';
import { EXPLAIN_SERVICE, type ExplainService } from './explain.types';
import { GeminiExplainService } from './providers/gemini-explain.service';
import { MockExplainService } from './providers/mock-explain.service';

/**
 * Picks the ExplainService implementation from EXPLAIN_PROVIDER:
 *   mock   → MockExplainService (default; no key needed)
 *   gemini → GeminiExplainService, or mock with a warning if GEMINI_API_KEY is missing
 */
@Module({
  imports: [AnalysisModule],
  controllers: [ExplainController],
  providers: [
    MockExplainService,
    {
      provide: EXPLAIN_SERVICE,
      inject: [AppConfig, MockExplainService],
      useFactory: (config: AppConfig, mock: MockExplainService): ExplainService => {
        const logger = new Logger('ExplainModule');
        if (config.get('EXPLAIN_PROVIDER') !== 'gemini') {
          logger.log('Explain provider: mock');
          return mock;
        }
        const key = config.get('GEMINI_API_KEY');
        if (!key) {
          logger.warn(
            'EXPLAIN_PROVIDER=gemini but GEMINI_API_KEY is empty: using the mock provider',
          );
          return mock;
        }
        logger.log(`Explain provider: Gemini (${config.get('GEMINI_MODEL')})`);
        return new GeminiExplainService(key, config.get('GEMINI_MODEL'));
      },
    },
  ],
})
export class ExplainModule {}
