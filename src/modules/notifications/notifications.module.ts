import { Global, Module } from '@nestjs/common';
import { EventNotifier } from './event-notifier.port.js';
import { DisabledReminderScheduler } from './disabled-reminder-scheduler.js';
import { LoggingEventNotifier } from './logging-event-notifier.js';
import { ReminderScheduler } from './reminder-scheduler.port.js';

@Global()
@Module({
  providers: [
    { provide: EventNotifier, useClass: LoggingEventNotifier },
    { provide: ReminderScheduler, useClass: DisabledReminderScheduler },
  ],
  exports: [EventNotifier, ReminderScheduler],
})
export class NotificationsModule {}
