import 'reflect-metadata';
import { BadRequestException, Logger, ValidationPipe, type ValidationError } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { AppConfig } from './config/app-config.service';

/** Flattens nested class-validator errors into [{ field: 'legs.0.lots', messages: [...] }]. */
function flatten(
  errors: ValidationError[],
  prefix = '',
): Array<{ field: string; messages: string[] }> {
  return errors.flatMap((e) => {
    const field = prefix ? `${prefix}.${e.property}` : e.property;
    const own = e.constraints ? [{ field, messages: Object.values(e.constraints) }] : [];
    return [...own, ...flatten(e.children ?? [], field)];
  });
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: false });
  const config = app.get(AppConfig);

  app.use(helmet());
  app.enableShutdownHooks();
  // The web app calls the API server-to-server through its own proxy, so CORS is
  // only needed if CORS_ORIGIN is set (e.g. to call the API from another frontend).
  const origins = config
    .get('CORS_ORIGIN')
    ?.split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  if (origins?.length) app.enableCors({ origin: origins });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: (errors) => {
        const details = flatten(errors);
        return new BadRequestException({
          message: details.map((d) => `${d.field}: ${d.messages.join(', ')}`).join('; '),
          details,
        });
      },
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());

  const port = config.get('PORT');
  await app.listen(port, '0.0.0.0');
  Logger.log(`OptionLens API listening on :${port}`, 'Bootstrap');
}

void bootstrap();
