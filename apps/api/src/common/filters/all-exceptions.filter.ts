import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Error as MongooseError } from 'mongoose';
import { EngineError } from '../../engine';
import { Prisma } from '../../generated/prisma/client';

/** 404 → "Not Found", 422 → "Unprocessable Entity". */
function statusText(code: number): string {
  const key = HttpStatus[code];
  if (!key) return 'Error';
  return key
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

/** The one error shape every endpoint returns. */
export interface ErrorBody {
  statusCode: number;
  error: string;
  message: string;
  /** Machine-readable detail, e.g. the list of CSV rows that failed validation. */
  details?: unknown;
  path: string;
  timestamp: string;
}

/**
 * Global error filter. Turns every thrown error into the same JSON shape and makes
 * sure internal errors never leak stack traces or SQL to the client.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();
    const { statusCode, message, details } = this.describe(exception);

    if (statusCode >= 500) {
      this.logger.error(
        `${req.method} ${req.url} → ${statusCode}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    const body: ErrorBody = {
      statusCode,
      error: statusText(statusCode),
      message,
      ...(details !== undefined ? { details } : {}),
      path: req.url,
      timestamp: new Date().toISOString(),
    };
    res.status(statusCode).json(body);
  }

  private describe(e: unknown): { statusCode: number; message: string; details?: unknown } {
    if (e instanceof HttpException) {
      const r = e.getResponse();
      if (typeof r === 'string') return { statusCode: e.getStatus(), message: r };
      const obj = r as { message?: unknown; details?: unknown };
      const msg = Array.isArray(obj.message)
        ? obj.message.join('; ')
        : typeof obj.message === 'string'
          ? obj.message
          : e.message;
      return { statusCode: e.getStatus(), message: msg, details: obj.details };
    }
    // The engine refuses inputs it cannot price (e.g. snapshot at or after expiry).
    if (e instanceof EngineError) {
      return { statusCode: HttpStatus.UNPROCESSABLE_ENTITY, message: e.message };
    }
    if (e instanceof Prisma.PrismaClientKnownRequestError) {
      if (e.code === 'P2002') return { statusCode: HttpStatus.CONFLICT, message: 'Already exists' };
      if (e.code === 'P2025') return { statusCode: HttpStatus.NOT_FOUND, message: 'Not found' };
    }
    if (e instanceof MongooseError.CastError) {
      return { statusCode: HttpStatus.BAD_REQUEST, message: `Invalid id: ${String(e.value)}` };
    }
    if (e instanceof MongooseError.ValidationError) {
      return { statusCode: HttpStatus.BAD_REQUEST, message: e.message };
    }
    return { statusCode: HttpStatus.INTERNAL_SERVER_ERROR, message: 'Internal server error' };
  }
}
