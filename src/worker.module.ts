import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { validateEnv } from './config/env.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { PrismaModule } from './shared/prisma/prisma.module.js';
import { ClockModule } from './shared/time/clock.module.js';

/** Background worker: reminder delivery and the 5-minute sweeper. */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    PrismaModule,
    ClockModule,
    ScheduleModule.forRoot(),
    NotificationsModule.forWorker(),
  ],
})
export class WorkerModule {}
