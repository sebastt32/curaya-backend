import { z } from 'zod';

const optionalString = z
  .string()
  .optional()
  .transform((value) =>
    value && value.trim() !== '' ? value.trim() : undefined,
  );

const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    DATABASE_URL: z
      .string({ error: 'DATABASE_URL is required' })
      .regex(/^postgres(ql)?:\/\//, 'DATABASE_URL must be a PostgreSQL URL'),
    CORS_ORIGINS: z
      .string()
      .optional()
      .transform((value) =>
        value
          ? value
              .split(',')
              .map((origin) => origin.trim())
              .filter(Boolean)
          : [],
      ),
    JWT_ACCESS_SECRET: z
      .string({ error: 'JWT_ACCESS_SECRET is required' })
      .min(32, 'JWT_ACCESS_SECRET must have at least 32 characters'),
    JWT_REFRESH_SECRET: z
      .string({ error: 'JWT_REFRESH_SECRET is required' })
      .min(32, 'JWT_REFRESH_SECRET must have at least 32 characters'),
    AUTH_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(10),
    /** Public origin of this API, used to build local signed file URLs. */
    PUBLIC_BASE_URL: optionalString,
    STORAGE_DRIVER: z.enum(['local', 'supabase']).default('local'),
    STORAGE_LOCAL_DIR: z.string().default('./storage'),
    /** HMAC secret for local signed file URLs; defaults to a key derived from JWT_ACCESS_SECRET. */
    FILE_URL_SECRET: optionalString,
    SUPABASE_URL: optionalString,
    SUPABASE_SERVICE_ROLE_KEY: optionalString,
    SUPABASE_BUCKET: z.string().default('credentials'),
    /** Without it the reminders queue is disabled and reminders stay pending. */
    REDIS_URL: optionalString,
    WHATSAPP_TOKEN: optionalString,
    WHATSAPP_PHONE_NUMBER_ID: optionalString,
    WHATSAPP_TEMPLATE_NAME: optionalString,
    WHATSAPP_TEMPLATE_LANGUAGE: z.string().default('es'),
    EXPO_ACCESS_TOKEN: optionalString,
    /** Serve Swagger at /api/docs. Defaults to true outside production. */
    API_DOCS_ENABLED: z
      .enum(['true', 'false'])
      .optional()
      .transform((value) =>
        value === undefined ? undefined : value === 'true',
      ),
  })
  .superRefine((env, ctx) => {
    if (env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_REFRESH_SECRET'],
        message: 'JWT_REFRESH_SECRET must differ from JWT_ACCESS_SECRET',
      });
    }
    // Credential files are sensitive: never keep them on an ephemeral local disk in production.
    if (env.NODE_ENV === 'production' && env.STORAGE_DRIVER !== 'supabase') {
      ctx.addIssue({
        code: 'custom',
        path: ['STORAGE_DRIVER'],
        message: 'STORAGE_DRIVER must be supabase in production',
      });
    }
    if (
      env.STORAGE_DRIVER === 'supabase' &&
      (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['SUPABASE_URL'],
        message:
          'SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required when STORAGE_DRIVER=supabase',
      });
    }
  })
  .transform((env) => ({
    ...env,
    API_DOCS_ENABLED: env.API_DOCS_ENABLED ?? env.NODE_ENV !== 'production',
  }));

export type Env = z.infer<typeof envSchema>;

/** Validates process.env at boot so misconfiguration fails fast. */
export function validateEnv(raw: Record<string, unknown>): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration — ${issues}`);
  }
  return result.data;
}
