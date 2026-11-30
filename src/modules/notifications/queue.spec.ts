import { BullMqReminderScheduler } from './bullmq-reminder-scheduler.js';
import { RemindersProcessor } from './reminders.processor.js';
import { ReminderSweeper } from './reminder-sweeper.service.js';

const NOW = new Date('2026-12-01T12:00:00Z');

function queueMock() {
  return { add: vi.fn().mockResolvedValue({}), getJob: vi.fn(), on: vi.fn() };
}

describe('BullMqReminderScheduler', () => {
  it('adds one delayed job per reminder with jobId = reminder.id, 3 attempts and exponential backoff', async () => {
    const queue = queueMock();
    const scheduler = new BullMqReminderScheduler(queue as any, () => NOW);
    await scheduler.schedule([
      { id: 'r1', scheduledFor: new Date('2026-12-01T13:00:00Z') },
      { id: 'r2', scheduledFor: new Date('2026-12-01T11:00:00Z') },
    ]);
    expect(queue.add).toHaveBeenNthCalledWith(
      1,
      'send',
      { reminderId: 'r1' },
      expect.objectContaining({
        jobId: 'r1',
        delay: 3_600_000,
        attempts: 3,
        backoff: { type: 'exponential', delay: 30_000 },
      }),
    );
    expect(queue.add.mock.calls[1][2]).toMatchObject({ jobId: 'r2', delay: 0 });
    expect(queue.on).toHaveBeenCalledWith('error', expect.any(Function));
  });

  it('reports whether the job of a reminder exists', async () => {
    const queue = queueMock();
    queue.getJob
      .mockResolvedValueOnce({ id: 'r1' })
      .mockResolvedValueOnce(undefined);
    const scheduler = new BullMqReminderScheduler(queue as any);
    await expect(scheduler.has('r1')).resolves.toBe(true);
    await expect(scheduler.has('r2')).resolves.toBe(false);
  });
});

describe('ReminderSweeper', () => {
  it('re-enqueues pending reminders whose job is missing', async () => {
    const prisma = {
      reminder: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'r1', scheduledFor: NOW },
          { id: 'r2', scheduledFor: NOW },
        ]),
      },
    };
    const scheduler = {
      has: vi.fn(async (id: string) => id === 'r1'),
      schedule: vi.fn(),
    };
    const sweeper = new ReminderSweeper(prisma as any, scheduler as any);
    await expect(sweeper.sweep()).resolves.toBe(1);
    expect(prisma.reminder.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: 'pending' } }),
    );
    expect(scheduler.schedule).toHaveBeenCalledWith([
      { id: 'r2', scheduledFor: NOW },
    ]);
  });

  it('never throws from the interval', async () => {
    const prisma = {
      reminder: { findMany: vi.fn().mockRejectedValue(new Error('db down')) },
    };
    await expect(
      new ReminderSweeper(prisma as any, {} as any).run(),
    ).resolves.toBeUndefined();
  });
});

describe('RemindersProcessor', () => {
  it('delivers with the 1-based attempt number and the job attempts', async () => {
    const delivery = { deliver: vi.fn().mockResolvedValue('sent') };
    const processor = new RemindersProcessor(delivery as any);
    await processor.process({
      data: { reminderId: 'r1' },
      attemptsMade: 2,
      opts: { attempts: 3 },
    } as any);
    expect(delivery.deliver).toHaveBeenCalledWith('r1', 3, 3);
  });
});
