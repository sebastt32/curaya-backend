import {
  ArgumentMetadata,
  Injectable,
  StandardSchemaValidationPipe,
} from '@nestjs/common';
import type { StandardSchemaV1 } from '@standard-schema/spec';
import { z } from 'zod';
import { AppError } from '../errors/app-error.js';

// User-facing validation messages are in Spanish.
z.config(z.locales.es());

function pathOf(issue: StandardSchemaV1.Issue, fallback: string): string {
  if (!issue.path?.length) return fallback;
  return issue.path
    .map((segment) =>
      typeof segment === 'object' && segment !== null
        ? String(segment.key)
        : String(segment),
    )
    .join('.');
}

/** Builds the contract VALIDATION_ERROR: `details.fields` maps each path to its first message. */
export function validationError(
  issues: readonly StandardSchemaV1.Issue[],
  fallbackPath = '_root',
): AppError {
  const fields: Record<string, string> = {};
  for (const issue of issues) {
    const path = pathOf(issue, fallbackPath);
    fields[path] ??= issue.message;
  }
  return new AppError('VALIDATION_ERROR', 'Los datos enviados no son válidos', {
    fields,
  });
}

/**
 * Global Standard Schema pipe (zod schemas declared with `@Body({ schema })`,
 * `@Query({ schema })` or `@Param('id', { schema })`) that reports errors in
 * the contract shape.
 */
@Injectable()
export class SchemaValidationPipe extends StandardSchemaValidationPipe {
  override async transform<T = unknown>(
    value: T,
    metadata: ArgumentMetadata,
  ): Promise<T> {
    const schema = metadata.schema;
    if (!schema || !this.toValidate(metadata)) return value;
    if (value && typeof value === 'object') this.stripProtoKeys(value);
    const result = await this.validate<T>(value, schema);
    if (result.issues)
      throw validationError(result.issues, metadata.data ?? metadata.type);
    return result.value;
  }
}

/** Parses a value with a zod schema, throwing the contract VALIDATION_ERROR. */
export function parseOrThrow<S extends z.ZodType>(
  schema: S,
  value: unknown,
  fallbackPath?: string,
): z.output<S> {
  const result = schema.safeParse(value);
  if (!result.success)
    throw validationError(
      result.error.issues as StandardSchemaV1.Issue[],
      fallbackPath,
    );
  return result.data;
}
