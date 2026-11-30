import { z } from 'zod';

export const uuidSchema = z.uuid();

/** Optional boolean from a query string ("true" / "false"). */
export const queryBoolean = z
  .enum(['true', 'false'])
  .transform((value) => value === 'true');
