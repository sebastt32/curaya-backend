export const REMINDERS_QUEUE = 'reminders';
export const REMINDER_JOB_NAME = 'send';
export const REMINDER_JOB_ATTEMPTS = 3;
export const REMINDER_BACKOFF_MS = 30_000;
export const SWEEP_INTERVAL_MS = 5 * 60 * 1000;

export type ReminderJobData = { reminderId: string };
