import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import type { Response } from 'express';
import { AppError, ErrorBody, ErrorCode } from './app-error.js';
import {
  isExclusionViolation,
  isRecordNotFound,
  isUniqueViolation,
} from './db-errors.js';

const UNIQUE_CODE_BY_MODEL: Record<string, ErrorCode> = {
  User: 'EMAIL_TAKEN',
  Professional: 'PROFILE_EXISTS',
  Review: 'ALREADY_REVIEWED',
};

const CODE_BY_STATUS: Record<number, ErrorCode> = {
  400: 'VALIDATION_ERROR',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  429: 'RATE_LIMITED',
};

/** Translates any thrown value into the contract error shape. */
export function toErrorBody(exception: unknown): ErrorBody {
  if (exception instanceof AppError) return exception.toBody();
  if (exception instanceof ThrottlerException)
    return new AppError('RATE_LIMITED').toBody();
  if (isExclusionViolation(exception))
    return new AppError('SLOT_TAKEN').toBody();
  if (isUniqueViolation(exception)) {
    const model = (exception as { meta?: { modelName?: string } }).meta
      ?.modelName;
    const code = model ? UNIQUE_CODE_BY_MODEL[model] : undefined;
    if (code) return new AppError(code).toBody();
  }
  if (isRecordNotFound(exception)) return new AppError('NOT_FOUND').toBody();
  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    // Multer's size limit: report it as the contract FILE_INVALID (400).
    if (status === 413) return new AppError('FILE_INVALID').toBody();
    const code = CODE_BY_STATUS[status];
    if (code) {
      const base = new AppError(code).toBody();
      return { ...base, statusCode: status };
    }
    if (status >= 400 && status < 500) {
      return {
        statusCode: status,
        code: 'VALIDATION_ERROR',
        message: 'Solicitud no válida',
      };
    }
    if (status === 503) {
      return {
        statusCode: 503,
        code: 'INTERNAL_ERROR',
        message: 'Servicio no disponible temporalmente',
      };
    }
  }
  // Body-parser and other middleware errors carry a 4xx `status`.
  const status = (exception as { status?: unknown } | null)?.status;
  if (typeof status === 'number' && status >= 400 && status < 500) {
    return {
      statusCode: status,
      code: 'VALIDATION_ERROR',
      message: 'Solicitud no válida',
    };
  }
  return new AppError('INTERNAL_ERROR').toBody();
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('ExceptionsFilter');

  catch(exception: unknown, host: ArgumentsHost): void {
    const body = toErrorBody(exception);
    if (body.statusCode >= 500 && body.statusCode !== 503) {
      // Logged server-side only; the client never sees internals.
      this.logger.error(
        exception instanceof Error
          ? (exception.stack ?? exception.message)
          : String(exception),
      );
    }
    if (host.getType() !== 'http') throw exception;
    const response = host.switchToHttp().getResponse<Response>();
    response.status(body.statusCode).json(body);
  }
}
