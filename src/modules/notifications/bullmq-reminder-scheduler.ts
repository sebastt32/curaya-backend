import { Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';
import {
  REMINDER_BACKOFF_MS,
  REMINDER_JOB_ATTEMPTS,
  REMINDER_JOB_NAME,
  ReminderJobData,
} from './queue.constants.js';
import {
  ReminderScheduler,
  ScheduledReminder,
} from './reminder-scheduler.port.js';

type ReminderQueue = Pick<Queue<ReminderJobData>, 'add' | 'getJob' | 'on'>;

const ENQUEUE_TIMEOUT_MS = 5_000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`Timed out after ${ms} ms`)),
      ms,
    );
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

/** Delayed BullMQ jobs, one per reminder, with jobId = reminder.id (idempotent). */
export class BullMqReminderScheduler extends ReminderScheduler {
  readonly enabled = true;
  private readonly logger = new Logger('ReminderScheduler');

  constructor(
    private readonly queue: ReminderQueue,
    private readonly now: () => Date = () => new Date(),
  ) {
    super();
    // An unhandled 'error' event would crash the process when Redis is unreachable.
    queue.on('error', (error: Error) =>
      this.logger.warn(`Redis queue error: ${error.message}`),
    );
  }

  async schedule(reminders: ScheduledReminder[]): Promise<void> {
    for (const reminder of reminders) {
      const delay = Math.max(
        0,
        reminder.scheduledFor.getTime() - this.now().getTime(),
      );
      await withTimeout(
        this.queue.add(
          REMINDER_JOB_NAME,
          { reminderId: reminder.id },
          {
            jobId: reminder.id,
            delay,
            attempts: REMINDER_JOB_ATTEMPTS,
            backoff: { type: 'exponential', delay: REMINDER_BACKOFF_MS },
            removeOnComplete: true,
            removeOnFail: { count: 1000 },
          },
        ),
        ENQUEUE_TIMEOUT_MS,
      );
    }
  }

  async has(reminderId: string): Promise<boolean> {
    return !!(await withTimeout(
      this.queue.getJob(reminderId),
      ENQUEUE_TIMEOUT_MS,
    ));
  }
}
