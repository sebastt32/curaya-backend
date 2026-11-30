import type { ReminderType } from '../../generated/prisma/enums.js';

export const REMINDER_OFFSETS_MS: Record<ReminderType, number> = {
  h24: 24 * 60 * 60 * 1000,
  h2: 2 * 60 * 60 * 1000,
};

/** Reminder send time for a booking start. */
export function reminderTime(type: ReminderType, startAt: Date): Date {
  return new Date(startAt.getTime() - REMINDER_OFFSETS_MS[type]);
}

/** h24 and h2 reminders that are still in the future. */
export function planReminders(
  startAt: Date,
  now: Date,
): { type: ReminderType; scheduledFor: Date }[] {
  return (Object.keys(REMINDER_OFFSETS_MS) as ReminderType[])
    .map((type) => ({ type, scheduledFor: reminderTime(type, startAt) }))
    .filter((r) => r.scheduledFor.getTime() > now.getTime());
}
