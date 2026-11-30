import 'dotenv/config';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ReminderSweeper } from './modules/notifications/reminder-sweeper.service.js';
import { WorkerModule } from './worker.module.js';

/** `node dist/worker.js` — Render background worker. */
async function bootstrap(): Promise<void> {
  const app = await NestFactory.createApplicationContext(WorkerModule);
  app.enableShutdownHooks();
  // Catch up immediately on start instead of waiting for the first interval.
  await app.get(ReminderSweeper).run();
  new Logger('Worker').log('CuraYa worker started (queue: reminders)');
}
await bootstrap();
