import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { MongooseModule } from '@nestjs/mongoose';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AnalysisModule } from './analysis/analysis.module';
import { AuthModule } from './auth/auth.module';
import { ChainsModule } from './chains/chains.module';
import { AppConfig } from './config/app-config.service';
import { AppConfigModule } from './config/config.module';
import { ExplainModule } from './explain/explain.module';
import { HealthController } from './health/health.controller';
import { PrismaModule } from './prisma/prisma.module';
import { StrategiesModule } from './strategies/strategies.module';

@Module({
  imports: [
    AppConfigModule,
    // Default rate limit for every route; auth routes are stricter (see AuthController).
    ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 300 }]),
    PrismaModule,
    MongooseModule.forRootAsync({
      inject: [AppConfig],
      useFactory: (config: AppConfig) => ({ uri: config.get('MONGODB_URI') }),
    }),
    AuthModule,
    ChainsModule,
    StrategiesModule,
    AnalysisModule,
    ExplainModule,
  ],
  controllers: [HealthController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
