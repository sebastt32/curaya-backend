import { BullModule, getQueueToken } from '@nestjs/bullmq';
import { DynamicModule, Logger, Module, Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Queue } from 'bullmq';
import type { Env } from '../../config/env.js';
import { Clock } from '../../shared/time/clock.js';
import { BullMqReminderScheduler } from './bullmq-reminder-scheduler.js';
import { DisabledReminderScheduler } from './disabled-reminder-scheduler.js';
import { EventNotifier } from './event-notifier.port.js';
import { ExpoPushSender } from './expo-push.sender.js';
import { PushEventNotifier } from './push-event-notifier.js';
import { PushSender } from './push-sender.port.js';
import { REMINDERS_QUEUE } from './queue.constants.js';
import { ReminderDeliveryService } from './reminder-delivery.service.js';
import { ReminderScheduler } from './reminder-scheduler.port.js';
import { ReminderSweeper } from './reminder-sweeper.service.js';
import { RemindersProcessor } from './reminders.processor.js';
import { WhatsAppCloudSender } from './whatsapp-cloud.sender.js';
import { WhatsAppSender } from './whatsapp-sender.port.js';

const adapterProviders: Provider[] = [
  {
    provide: PushSender,
    inject: [ConfigService],
    // Expo needs no credentials, but outside production pushes are only sent with an access token.
    useFactory: (config: ConfigService<Env, true>) =>
      new ExpoPushSender(
        config.get('NODE_ENV', { infer: true }) === 'production' ||
          !!config.get('EXPO_ACCESS_TOKEN', { infer: true }),
        config.get('EXPO_ACCESS_TOKEN', { infer: true }),
      ),
  },
  {
    provide: WhatsAppSender,
    inject: [ConfigService],
    useFactory: (config: ConfigService<Env, true>) =>
      new WhatsAppCloudSender({
        token: config.get('WHATSAPP_TOKEN', { infer: true }),
        phoneNumberId: config.get('WHATSAPP_PHONE_NUMBER_ID', { infer: true }),
        templateName: config.get('WHATSAPP_TEMPLATE_NAME', { infer: true }),
        language: config.get('WHATSAPP_TEMPLATE_LANGUAGE', { infer: true }),
      }),
  },
  { provide: EventNotifier, useClass: PushEventNotifier },
];

function redisUrl(): string | undefined {
  return process.env.REDIS_URL?.trim() || undefined;
}

const bullMqSchedulerProvider: Provider = {
  provide: BullMqReminderScheduler,
  inject: [getQueueToken(REMINDERS_QUEUE), Clock],
  useFactory: (queue: Queue, clock: Clock) =>
    new BullMqReminderScheduler(queue, () => clock.now()),
};

/**
 * Notification channels and the reminders queue. The queue is enabled only
 * when REDIS_URL is set; without it the API still boots and reminders stay
 * `pending` (the worker's sweeper enqueues them later).
 */
@Module({})
export class NotificationsModule {
  /** API process: producers only. */
  static forApi(): DynamicModule {
    const url = redisUrl();
    if (!url) {
      new Logger('NotificationsModule').warn(
        'REDIS_URL is not set: reminders queue disabled',
      );
      return {
        module: NotificationsModule,
        global: true,
        providers: [
          ...adapterProviders,
          { provide: ReminderScheduler, useClass: DisabledReminderScheduler },
        ],
        exports: [EventNotifier, ReminderScheduler],
      };
    }
    return {
      module: NotificationsModule,
      global: true,
      imports: [
        // Fail fast instead of hanging requests while Redis is unreachable.
        BullModule.forRoot({ connection: { url, enableOfflineQueue: false } }),
        BullModule.registerQueue({ name: REMINDERS_QUEUE }),
      ],
      providers: [
        ...adapterProviders,
        bullMqSchedulerProvider,
        { provide: ReminderScheduler, useExisting: BullMqReminderScheduler },
      ],
      exports: [EventNotifier, ReminderScheduler],
    };
  }

  /** Worker process: consumer, sweeper and delivery adapters. Requires REDIS_URL. */
  static forWorker(): DynamicModule {
    const url = redisUrl();
    if (!url) throw new Error('REDIS_URL is required to run the worker');
    return {
      module: NotificationsModule,
      imports: [
        BullModule.forRoot({ connection: { url, maxRetriesPerRequest: null } }),
        BullModule.registerQueue({ name: REMINDERS_QUEUE }),
      ],
      providers: [
        ...adapterProviders,
        bullMqSchedulerProvider,
        ReminderDeliveryService,
        RemindersProcessor,
        ReminderSweeper,
      ],
    };
  }
}
