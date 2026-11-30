/**
 * Business timezone helpers. America/Bogota is UTC-05:00 all year (no DST),
 * so conversions are a fixed offset.
 */
export const BOGOTA_OFFSET_MINUTES = -5 * 60;
const OFFSET_MS = BOGOTA_OFFSET_MINUTES * 60_000;

export const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/** "HH:mm" → minutes since midnight. */
export function timeToMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

/** Minutes since midnight → "HH:mm". */
export function minutesToTime(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Time-of-day columns (Postgres TIME) are carried by Prisma as 1970-01-01 UTC dates. */
export function timeToDbDate(time: string): Date {
  return new Date(Date.UTC(1970, 0, 1, 0, timeToMinutes(time)));
}

export function dbDateToTime(date: Date): string {
  return minutesToTime(date.getUTCHours() * 60 + date.getUTCMinutes());
}

/** Validates a real calendar date "YYYY-MM-DD". */
export function isValidDate(date: string): boolean {
  if (!DATE_PATTERN.test(date)) return false;
  const [y, m, d] = date.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  return (
    utc.getUTCFullYear() === y &&
    utc.getUTCMonth() === m - 1 &&
    utc.getUTCDate() === d
  );
}

/** UTC instant of a Bogota local date + minutes since midnight. */
export function bogotaToUtc(date: string, minutes: number): Date {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 0, minutes) - OFFSET_MS);
}

/** Bogota local calendar date ("YYYY-MM-DD") of an instant. */
export function bogotaDateOf(instant: Date): string {
  return new Date(instant.getTime() + OFFSET_MS).toISOString().slice(0, 10);
}

/** ISO weekday (1 = Monday … 7 = Sunday) of a "YYYY-MM-DD" date. */
export function isoWeekday(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return day === 0 ? 7 : day;
}

/** Adds whole days to a "YYYY-MM-DD" date. */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

const WEEKDAYS = [
  'lunes',
  'martes',
  'miércoles',
  'jueves',
  'viernes',
  'sábado',
  'domingo',
];
const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

/** Human Spanish date-time in Bogota, e.g. "lunes 7 de diciembre, 8:00 a. m.". */
export function formatBogota(instant: Date): string {
  const date = bogotaDateOf(instant);
  const [, m, d] = date.split('-').map(Number);
  const local = new Date(instant.getTime() + OFFSET_MS);
  const hours = local.getUTCHours();
  const minutes = String(local.getUTCMinutes()).padStart(2, '0');
  const h12 = hours % 12 === 0 ? 12 : hours % 12;
  const suffix = hours < 12 ? 'a. m.' : 'p. m.';
  return `${WEEKDAYS[isoWeekday(date) - 1]} ${d} de ${MONTHS[m - 1]}, ${h12}:${minutes} ${suffix}`;
}
