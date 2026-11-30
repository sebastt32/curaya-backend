import type { PushMessage } from './event-notifier.port.js';

/** Delivers a push notification to one device token. */
export abstract class PushSender {
  abstract send(token: string, message: PushMessage): Promise<void>;
}
