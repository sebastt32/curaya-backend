import { z } from 'zod';
import { AppError } from '../errors/app-error.js';
import { SchemaValidationPipe } from './validation.pipe.js';

describe('SchemaValidationPipe', () => {
  const pipe = new SchemaValidationPipe();
  const schema = z.object({
    name: z.string().min(2),
    nested: z.object({ age: z.number() }),
  });

  it('returns the parsed value', async () => {
    await expect(
      pipe.transform(
        { name: 'Ana', nested: { age: 3 } },
        { type: 'body', schema },
      ),
    ).resolves.toEqual({ name: 'Ana', nested: { age: 3 } });
  });

  it('throws VALIDATION_ERROR with details.fields keyed by path', async () => {
    const error = (await pipe
      .transform({ name: 'A', nested: { age: 'x' } }, { type: 'body', schema })
      .catch((e: unknown) => e)) as AppError;
    expect(error).toBeInstanceOf(AppError);
    expect(error.toBody()).toMatchObject({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      details: {
        fields: { name: expect.any(String), 'nested.age': expect.any(String) },
      },
    });
  });

  it('uses the parameter name when the issue has no path', async () => {
    const error = (await pipe
      .transform('nope', { type: 'param', data: 'id', schema: z.uuid() })
      .catch((e: unknown) => e)) as AppError;
    expect(error.details).toEqual({ fields: { id: expect.any(String) } });
  });

  it('skips parameters without schema', async () => {
    await expect(pipe.transform('raw', { type: 'body' })).resolves.toBe('raw');
  });
});
