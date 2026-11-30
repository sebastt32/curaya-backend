import {
  addDays,
  bogotaDateOf,
  bogotaToUtc,
  isoWeekday,
  timeToMinutes,
} from '../../shared/time/bogota.js';

export const LEAD_TIME_MINUTES = 60;
export const MAX_DAYS_AHEAD = 60;

export type Interval = { startAt: Date; endAt: Date };
export type WeeklyBlock = {
  weekday: number;
  startTime: string;
  endTime: string;
};

export type SlotInput = {
  /** Bogota calendar date "YYYY-MM-DD". */
  date: string;
  blocks: WeeklyBlock[];
  durationMin: number;
  now: Date;
  /** Non-cancelled bookings of the professional; omitted when only validating a start time. */
  busy: Interval[];
};

/**
 * Bookable slots of one service on one day: consecutive slots of the service
 * duration inside the availability blocks of that weekday, at least one hour
 * ahead, at most 60 days ahead, and not overlapping busy intervals.
 */
export function computeSlots({
  date,
  blocks,
  durationMin,
  now,
  busy,
}: SlotInput): Interval[] {
  const today = bogotaDateOf(now);
  if (date < today || date > addDays(today, MAX_DAYS_AHEAD)) return [];

  const earliest = now.getTime() + LEAD_TIME_MINUTES * 60_000;
  const weekday = isoWeekday(date);
  const slots: Interval[] = [];
  const dayBlocks = blocks
    .filter((b) => b.weekday === weekday)
    .sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));

  for (const block of dayBlocks) {
    const end = timeToMinutes(block.endTime);
    for (
      let start = timeToMinutes(block.startTime);
      start + durationMin <= end;
      start += durationMin
    ) {
      const startAt = bogotaToUtc(date, start);
      const endAt = bogotaToUtc(date, start + durationMin);
      if (startAt.getTime() < earliest) continue;
      if (busy.some((b) => startAt < b.endAt && b.startAt < endAt)) continue;
      slots.push({ startAt, endAt });
    }
  }
  return slots;
}
