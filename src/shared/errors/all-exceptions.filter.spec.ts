import {
  BadRequestException,
  NotFoundException,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { AppError } from './app-error.js';
import { AllExceptionsFilter, toErrorBody } from './all-exceptions.filter.js';

describe('toErrorBody', () => {
  it('keeps AppError code, message and details', () => {
    const body = toErrorBody(
      new AppError('VALIDATION_ERROR', 'mal', { fields: { a: 'b' } }),
    );
    expect(body).toEqual({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'mal',
      details: { fields: { a: 'b' } },
    });
  });

  it('maps throttling to 429 RATE_LIMITED', () => {
    expect(toErrorBody(new ThrottlerException())).toMatchObject({
      statusCode: 429,
      code: 'RATE_LIMITED',
    });
  });

  it('maps the bookings exclusion violation (SQLSTATE 23P01) to 409 SLOT_TAKEN', () => {
    const driverError = {
      name: 'DriverAdapterError',
      cause: { originalCode: '23P01', kind: 'postgres' },
    };
    const prismaError = Object.assign(new Error('db'), {
      code: 'P2010',
      meta: { driverAdapterError: driverError },
    });
    expect(toErrorBody(prismaError)).toMatchObject({
      statusCode: 409,
      code: 'SLOT_TAKEN',
    });
    expect(
      toErrorBody(
        new Error('violates exclusion constraint "bookings_no_overlap"'),
      ),
    ).toMatchObject({ code: 'SLOT_TAKEN' });
  });

  it('maps a unique violation to the code of its model', () => {
    const error = Object.assign(new Error('unique'), {
      code: 'P2002',
      meta: { modelName: 'User' },
    });
    expect(toErrorBody(error)).toMatchObject({
      statusCode: 409,
      code: 'EMAIL_TAKEN',
    });
    const review = Object.assign(new Error('unique'), {
      code: 'P2002',
      meta: { modelName: 'Review' },
    });
    expect(toErrorBody(review)).toMatchObject({
      statusCode: 409,
      code: 'ALREADY_REVIEWED',
    });
  });

  it('maps Nest HTTP exceptions by status', () => {
    expect(toErrorBody(new NotFoundException())).toMatchObject({
      statusCode: 404,
      code: 'NOT_FOUND',
    });
    expect(toErrorBody(new BadRequestException())).toMatchObject({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
    });
    expect(toErrorBody(new PayloadTooLargeException())).toMatchObject({
      statusCode: 400,
      code: 'FILE_INVALID',
    });
  });

  it('keeps 503 Service Unavailable (readiness) as INTERNAL_ERROR', () => {
    expect(toErrorBody(new ServiceUnavailableException())).toMatchObject({
      statusCode: 503,
      code: 'INTERNAL_ERROR',
    });
  });

  it('hides unknown errors behind INTERNAL_ERROR', () => {
    const body = toErrorBody(new Error('connection string postgres://secret'));
    expect(body).toEqual({
      statusCode: 500,
      code: 'INTERNAL_ERROR',
      message: 'Ocurrió un error inesperado',
    });
  });
});

describe('AllExceptionsFilter', () => {
  it('writes the error body with its status', () => {
    const json = vi.fn();
    const status = vi.fn(() => ({ json }));
    const host = {
      getType: () => 'http',
      switchToHttp: () => ({ getResponse: () => ({ status }) }),
    };
    new AllExceptionsFilter().catch(new AppError('FORBIDDEN'), host as any);
    expect(status).toHaveBeenCalledWith(403);
    expect(json).toHaveBeenCalledWith({
      statusCode: 403,
      code: 'FORBIDDEN',
      message: expect.any(String),
    });
  });
});
