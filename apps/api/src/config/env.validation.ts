import { plainToInstance, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';

/**
 * Every environment variable the API reads, validated once at startup.
 * A missing or malformed value stops the app with a clear message instead of
 * failing later on the first request.
 */
export class EnvironmentVariables {
  @Type(() => Number)
  @IsInt()
  PORT = 4000;

  @IsString()
  DATABASE_URL!: string;

  @IsString()
  MONGODB_URI!: string;

  @IsString()
  @MinLength(16, { message: 'JWT_SECRET must be at least 16 characters' })
  JWT_SECRET!: string;

  @IsString()
  JWT_EXPIRES_IN = '1d';

  /** Annual risk-free rate for Black–Scholes, as a decimal (0.065 = 6.5%). */
  @Type(() => Number)
  @IsNumber()
  @Min(-0.05)
  @Max(0.5)
  RISK_FREE_RATE = 0.065;

  @IsIn(['mock', 'gemini'])
  EXPLAIN_PROVIDER: 'mock' | 'gemini' = 'mock';

  @IsOptional()
  @IsString()
  GEMINI_API_KEY?: string;

  @IsString()
  GEMINI_MODEL = 'gemini-3.8-flash';

  /** Comma-separated list of browser origins allowed to call the API directly. */
  @IsOptional()
  @IsString()
  CORS_ORIGIN?: string;
}

export function validateEnv(config: Record<string, unknown>): EnvironmentVariables {
  const env = plainToInstance(EnvironmentVariables, config, { enableImplicitConversion: false });
  const errors = validateSync(env, { skipMissingProperties: false });
  if (errors.length > 0) {
    const lines = errors.flatMap((e) => Object.values(e.constraints ?? {}));
    throw new Error(`Invalid environment configuration:\n  - ${lines.join('\n  - ')}`);
  }
  return env;
}
