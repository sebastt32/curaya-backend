import { Injectable, Logger } from '@nestjs/common';
import {
  ReminderScheduler,
  ScheduledReminder,
} from './reminder-scheduler.port.js';

/** Used when REDIS_URL is unset: reminders stay `pending` in the database. */
@Injectable()
export class DisabledReminderScheduler extends ReminderScheduler {
  readonly enabled = false;
  private readonly logger = new Logger('ReminderScheduler');

  schedule(reminders: ScheduledReminder[]): Promise<void> {
    if (reminders.length) {
      this.logger.warn(
        `Queue disabled (REDIS_URL unset): ${reminders.length} reminder(s) left pending`,
      );
    }
    return Promise.resolve();
  }
}
