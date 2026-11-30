import { Global, Module } from '@nestjs/common';
import { EventNotifier } from './event-notifier.port.js';
import { LoggingEventNotifier } from './logging-event-notifier.js';

@Global()
@Module({
  providers: [{ provide: EventNotifier, useClass: LoggingEventNotifier }],
  exports: [EventNotifier],
})
export class NotificationsModule {}
