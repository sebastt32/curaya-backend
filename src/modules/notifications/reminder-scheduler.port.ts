export type ScheduledReminder = { id: string; scheduledFor: Date };

/**
 * Enqueues reminder deliveries after the booking commit. Implementations must
 * not throw into the booking flow: a reminder that could not be enqueued stays
 * `pending` and is picked up by the sweeper.
 */
export abstract class ReminderScheduler {
  abstract readonly enabled: boolean;
  abstract schedule(reminders: ScheduledReminder[]): Promise<void>;
}
