import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import {
  REMINDER_JOB_ATTEMPTS,
  REMINDERS_QUEUE,
  ReminderJobData,
} from './queue.constants.js';
import {
  DeliveryResult,
  ReminderDeliveryService,
} from './reminder-delivery.service.js';

/** BullMQ consumer (worker process only). */
@Processor(REMINDERS_QUEUE)
export class RemindersProcessor extends WorkerHost {
  private readonly logger = new Logger(RemindersProcessor.name);

  constructor(private readonly delivery: ReminderDeliveryService) {
    super();
  }

  async process(job: Job<ReminderJobData>): Promise<DeliveryResult> {
    const result = await this.delivery.deliver(
      job.data.reminderId,
      job.attemptsMade + 1,
      job.opts.attempts ?? REMINDER_JOB_ATTEMPTS,
    );
    this.logger.log(`Reminder ${job.data.reminderId}: ${result}`);
    return result;
  }
}
