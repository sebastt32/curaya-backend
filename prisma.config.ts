import 'dotenv/config';
import { defineConfig } from 'prisma/config';

// Migrations need a direct (non-pooled) connection; fall back to DATABASE_URL
// locally and in CI, where both are the same.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    url: process.env.DIRECT_URL || process.env.DATABASE_URL,
  },
});
