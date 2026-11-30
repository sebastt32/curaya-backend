import {
  addDays,
  bogotaDateOf,
  bogotaToUtc,
  formatBogota,
  isoWeekday,
  isValidDate,
} from './bogota.js';

describe('Bogota time helpers', () => {
  it('converts local date/time to UTC (UTC-5, no DST)', () => {
    expect(bogotaToUtc('2026-12-07', 8 * 60).toISOString()).toBe(
      '2026-12-07T13:00:00.000Z',
    );
    expect(bogotaDateOf(new Date('2026-12-08T04:59:00Z'))).toBe('2026-12-07');
  });

  it('computes ISO weekdays and adds days across months', () => {
    expect(isoWeekday('2026-12-07')).toBe(1);
    expect(isoWeekday('2026-12-13')).toBe(7);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('validates calendar dates', () => {
    expect(isValidDate('2026-02-29')).toBe(false);
    expect(isValidDate('2028-02-29')).toBe(true);
    expect(isValidDate('2026-1-01')).toBe(false);
  });

  it('formats a Spanish date-time in Bogota', () => {
    expect(formatBogota(new Date('2026-12-07T13:00:00Z'))).toBe(
      'lunes 7 de diciembre, 8:00 a. m.',
    );
    expect(formatBogota(new Date('2026-12-13T19:30:00Z'))).toBe(
      'domingo 13 de diciembre, 2:30 p. m.',
    );
  });
});
