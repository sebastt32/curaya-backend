/**
 * Helpers to recognise PostgreSQL / Prisma errors regardless of how the
 * driver adapter wraps them (PrismaClientKnownRequestError, DriverAdapterError
 * or a raw pg error).
 */

const SQLSTATE = /^[0-9A-Z]{5}$/;

function collectCodes(
  error: unknown,
  depth = 0,
  codes = new Set<string>(),
): Set<string> {
  if (!error || typeof error !== 'object' || depth > 6) return codes;
  const record = error as Record<string, unknown>;
  for (const key of ['code', 'originalCode']) {
    const value = record[key];
    if (typeof value === 'string') codes.add(value);
  }
  for (const key of ['cause', 'meta', 'driverAdapterError']) {
    collectCodes(record[key], depth + 1, codes);
  }
  return codes;
}

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  return typeof error === 'string' ? error : '';
}

/** Returns true when the error has the given SQLSTATE anywhere in its chain. */
export function hasSqlState(error: unknown, sqlState: string): boolean {
  if (!SQLSTATE.test(sqlState)) return false;
  return (
    collectCodes(error).has(sqlState) || messageOf(error).includes(sqlState)
  );
}

/** Unique constraint violation (Prisma P2002 or SQLSTATE 23505). */
export function isUniqueViolation(error: unknown): boolean {
  const codes = collectCodes(error);
  return codes.has('P2002') || codes.has('23505');
}

/** Exclusion constraint violation (SQLSTATE 23P01), e.g. bookings_no_overlap. */
export function isExclusionViolation(error: unknown): boolean {
  return (
    hasSqlState(error, '23P01') ||
    messageOf(error).includes('bookings_no_overlap')
  );
}

/** Prisma "record to update/delete not found". */
export function isRecordNotFound(error: unknown): boolean {
  return collectCodes(error).has('P2025');
}

/** Deadlock (40P01) or serialization failure (40001); the transaction can be retried. */
export function isRetryableTransactionError(error: unknown): boolean {
  const codes = collectCodes(error);
  return codes.has('40P01') || codes.has('40001') || codes.has('P2034');
}
