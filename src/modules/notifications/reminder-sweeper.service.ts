import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { PrismaService } from '../../shared/prisma/prisma.service.js';
import { BullMqReminderScheduler } from './bullmq-reminder-scheduler.js';
import { SWEEP_INTERVAL_MS } from './queue.constants.js';

const SWEEP_BATCH = 500;

/**
 * Re-enqueues `pending` reminders whose job is missing, e.g. when Redis was
 * down right after the booking commit or the API ran without REDIS_URL.
 */
@Injectable()
export class ReminderSweeper {
  private readonly logger = new Logger(ReminderSweeper.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly scheduler: BullMqReminderScheduler,
  ) {}

  @Interval(SWEEP_INTERVAL_MS)
  async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const count = await this.sweep();
      if (count) this.logger.log(`Re-enqueued ${count} pending reminder(s)`);
    } catch (error) {
      this.logger.error(`Reminder sweep failed: ${String(error)}`);
    } finally {
      this.running = false;
    }
  }

  async sweep(): Promise<number> {
    const pending = await this.prisma.reminder.findMany({
      where: { status: 'pending' },
      select: { id: true, scheduledFor: true },
      orderBy: { scheduledFor: 'asc' },
      take: SWEEP_BATCH,
    });
    const missing = [];
    for (const reminder of pending) {
      if (!(await this.scheduler.has(reminder.id))) missing.push(reminder);
    }
    await this.scheduler.schedule(missing);
    return missing.length;
  }
}
