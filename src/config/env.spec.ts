import { validateEnv } from './env.js';

const base = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  JWT_ACCESS_SECRET: 'a'.repeat(32),
  JWT_REFRESH_SECRET: 'b'.repeat(32),
};

describe('validateEnv', () => {
  it('applies defaults for optional variables', () => {
    const env = validateEnv(base);
    expect(env).toMatchObject({
      NODE_ENV: 'development',
      PORT: 3000,
      DATABASE_URL: base.DATABASE_URL,
      CORS_ORIGINS: [],
      AUTH_RATE_LIMIT_PER_MINUTE: 10,
      STORAGE_DRIVER: 'local',
      STORAGE_LOCAL_DIR: './storage',
      SUPABASE_BUCKET: 'credentials',
    });
    expect(env.REDIS_URL).toBeUndefined();
    expect(env.WHATSAPP_TOKEN).toBeUndefined();
  });

  it('parses PORT and a comma-separated CORS_ORIGINS list', () => {
    const env = validateEnv({
      ...base,
      PORT: '8080',
      CORS_ORIGINS: 'https://admin.curaya.co, http://localhost:8081',
    });
    expect(env.PORT).toBe(8080);
    expect(env.CORS_ORIGINS).toEqual([
      'https://admin.curaya.co',
      'http://localhost:8081',
    ]);
  });

  it('rejects a missing DATABASE_URL with a readable message', () => {
    const { DATABASE_URL: _omit, ...rest } = base;
    expect(() => validateEnv(rest)).toThrow(/DATABASE_URL/);
  });

  it('rejects a DATABASE_URL that is not postgres', () => {
    expect(() => validateEnv({ ...base, DATABASE_URL: 'mysql://x' })).toThrow(
      /DATABASE_URL/,
    );
  });

  it('requires JWT secrets of at least 32 characters', () => {
    expect(() => validateEnv({ ...base, JWT_ACCESS_SECRET: 'short' })).toThrow(
      /JWT_ACCESS_SECRET/,
    );
    const { JWT_REFRESH_SECRET: _omit, ...rest } = base;
    expect(() => validateEnv(rest)).toThrow(/JWT_REFRESH_SECRET/);
  });

  it('treats an empty REDIS_URL as unset (queue disabled)', () => {
    expect(validateEnv({ ...base, REDIS_URL: '' }).REDIS_URL).toBeUndefined();
  });

  it('requires Supabase credentials when STORAGE_DRIVER=supabase', () => {
    expect(() => validateEnv({ ...base, STORAGE_DRIVER: 'supabase' })).toThrow(
      /SUPABASE_URL/,
    );
    expect(
      validateEnv({
        ...base,
        STORAGE_DRIVER: 'supabase',
        SUPABASE_URL: 'https://x.supabase.co',
        SUPABASE_SERVICE_ROLE_KEY: 'key',
      }).STORAGE_DRIVER,
    ).toBe('supabase');
  });

  it('rejects identical access and refresh secrets', () => {
    expect(() =>
      validateEnv({ ...base, JWT_REFRESH_SECRET: base.JWT_ACCESS_SECRET }),
    ).toThrow(/JWT_REFRESH_SECRET/);
  });

  it('requires Supabase storage in production', () => {
    expect(() => validateEnv({ ...base, NODE_ENV: 'production' })).toThrow(
      /STORAGE_DRIVER/,
    );
  });

  it('enables API docs by default except in production', () => {
    const supabase = {
      STORAGE_DRIVER: 'supabase',
      SUPABASE_URL: 'https://x.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'key',
    };
    expect(validateEnv(base).API_DOCS_ENABLED).toBe(true);
    expect(
      validateEnv({ ...base, ...supabase, NODE_ENV: 'production' })
        .API_DOCS_ENABLED,
    ).toBe(false);
    expect(
      validateEnv({
        ...base,
        ...supabase,
        NODE_ENV: 'production',
        API_DOCS_ENABLED: 'true',
      }).API_DOCS_ENABLED,
    ).toBe(true);
  });
});
