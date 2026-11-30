import { tmpdir } from 'node:os';
import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // Suites share one database; run files one after another.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL:
        process.env.DATABASE_URL ?? 'postgresql://curaya:curaya@localhost:5432/curaya_test',
      JWT_ACCESS_SECRET: 'test-access-secret-0123456789abcdef',
      JWT_REFRESH_SECRET: 'test-refresh-secret-0123456789abcdef',
      AUTH_RATE_LIMIT_PER_MINUTE: '1000',
      STORAGE_DRIVER: 'local',
      // Uploaded test files live outside the repository.
      STORAGE_LOCAL_DIR: path.join(tmpdir(), 'curaya-e2e-storage'),
      PUBLIC_BASE_URL: 'http://127.0.0.1',
      REDIS_URL: '',
    },
  },
});
