import { Injectable, Logger } from '@nestjs/common';
import { EventNotifier, PushMessage } from './event-notifier.port.js';

/** Fallback notifier that only logs (no push delivery). */
@Injectable()
export class LoggingEventNotifier extends EventNotifier {
  private readonly logger = new Logger('EventNotifier');

  notifyUser(userId: string, message: PushMessage): Promise<void> {
    this.logger.log(`[push disabled] to user ${userId}: ${message.title}`);
    return Promise.resolve();
  }
}
