import pg from 'pg';

/**
 * DB-backed e2e suites run only when DATABASE_URL points to a reachable
 * PostgreSQL (CI always has one). Set E2E_REQUIRE_DB=true to turn a missing
 * database into a failure instead of a skip.
 */
export async function isDatabaseReachable(): Promise<boolean> {
  const client = new pg.Client({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 2000,
  });
  try {
    await client.connect();
    await client.query('SELECT 1 FROM users LIMIT 1');
    return true;
  } catch (error) {
    if (process.env.E2E_REQUIRE_DB === 'true') {
      throw new Error(
        `E2E_REQUIRE_DB is set but the database is unreachable: ${String(error)}`,
      );
    }
    return false;
  } finally {
    await client.end().catch(() => undefined);
  }
}

const TABLES = [
  'audit_logs',
  'reviews',
  'reminders',
  'booking_status_history',
  'bookings',
  'availability_schedules',
  'services',
  'credentials',
  'professionals',
  'users',
];

/** Empties every business table; the seeded catalog stays. */
export async function truncateAll(): Promise<void> {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query(
      `TRUNCATE ${TABLES.map((t) => `"${t}"`).join(', ')} RESTART IDENTITY CASCADE`,
    );
  } finally {
    await client.end();
  }
}
