import type { INestApplicationContext } from '@nestjs/common';
import { bookableProfessional } from './support/booking-fixtures.js';
import { isDatabaseReachable, truncateAll } from './support/database.js';
import { createTestApp, registerUser, TestApp } from './support/test-app.js';

const hasDb = await isDatabaseReachable();
const redisUrl = process.env.E2E_REDIS_URL;
if (process.env.E2E_REQUIRE_REDIS === 'true' && !redisUrl) {
  throw new Error('E2E_REQUIRE_REDIS is set but E2E_REDIS_URL is missing');
}

/** Worker process against real PostgreSQL and Redis (CI services). */
describe.skipIf(!hasDb || !redisUrl)(
  'F6 Reminders worker (e2e, PostgreSQL + Redis)',
  () => {
    let t: TestApp;
    let worker: INestApplicationContext;
    const previousRedis = process.env.REDIS_URL;

    beforeAll(async () => {
      await truncateAll();
      t = await createTestApp();
      process.env.REDIS_URL = redisUrl;
      const { NestFactory } = await import('@nestjs/core');
      const { WorkerModule } = await import('../src/worker.module.js');
      worker = await NestFactory.createApplicationContext(WorkerModule, {
        logger: ['error', 'warn'],
      });
    });

    afterAll(async () => {
      await worker?.close();
      await t?.app.close();
      process.env.REDIS_URL = previousRedis;
    });

    async function waitForStatus(id: string, status: string): Promise<string> {
      for (let i = 0; i < 60; i++) {
        const reminder = await t.prisma.reminder.findUniqueOrThrow({
          where: { id },
        });
        if (reminder.status === status) return reminder.status;
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      return (await t.prisma.reminder.findUniqueOrThrow({ where: { id } }))
        .status;
    }

    it('sweeper enqueues a due pending reminder and the worker sends it (or skips it when cancelled)', async () => {
      const { ReminderSweeper } =
        await import('../src/modules/notifications/reminder-sweeper.service.js');
      const pro = await bookableProfessional(t);
      const client = await registerUser(t, 'client');
      const startAt = new Date(Date.now() + 2 * 60 * 60 * 1000 - 60_000);
      const make = async (
        status: 'scheduled' | 'cancelled',
        offsetMs: number,
      ) => {
        const booking = await t.prisma.booking.create({
          data: {
            clientId: client.user.id,
            professionalId: pro.professionalId,
            serviceId: pro.serviceId,
            startAt: new Date(startAt.getTime() + offsetMs),
            endAt: new Date(startAt.getTime() + offsetMs + 3_600_000),
            status,
          },
        });
        return t.prisma.reminder.create({
          data: {
            bookingId: booking.id,
            type: 'h2',
            scheduledFor: new Date(booking.startAt.getTime() - 2 * 3_600_000),
          },
        });
      };
      const due = await make('scheduled', 0);
      const cancelled = await make('cancelled', 0);

      await worker.get(ReminderSweeper).sweep();

      expect(await waitForStatus(due.id, 'sent')).toBe('sent');
      expect(await waitForStatus(cancelled.id, 'skipped')).toBe('skipped');
      const sent = await t.prisma.reminder.findUniqueOrThrow({
        where: { id: due.id },
      });
      expect(sent.attempts).toBe(1);
      expect(sent.sentAt).toBeInstanceOf(Date);
    });
  },
);
