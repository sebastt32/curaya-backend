import { Logger } from '@nestjs/common';
import type { PushMessage } from './event-notifier.port.js';
import { PushSender } from './push-sender.port.js';

export const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

type FetchFn = typeof fetch;

/**
 * Expo Push API adapter. When disabled (dev/test without credentials) it logs
 * instead of sending.
 */
export class ExpoPushSender extends PushSender {
  private readonly logger = new Logger('ExpoPush');

  constructor(
    private readonly enabled: boolean,
    private readonly accessToken?: string,
    private readonly fetchFn: FetchFn = fetch,
  ) {
    super();
  }

  async send(token: string, message: PushMessage): Promise<void> {
    if (!this.enabled) {
      this.logger.log(
        `[push disabled] "${message.title}" ${JSON.stringify(message.data ?? {})}`,
      );
      return;
    }
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    };
    if (this.accessToken) headers.Authorization = `Bearer ${this.accessToken}`;
    const response = await this.fetchFn(EXPO_PUSH_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        to: token,
        title: message.title,
        body: message.body,
        data: message.data ?? {},
        sound: 'default',
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok)
      throw new Error(`Expo push failed with status ${response.status}`);
    const result = (await response.json()) as {
      data?: { status?: string; message?: string };
    };
    if (result.data?.status === 'error') {
      throw new Error(
        `Expo push rejected: ${result.data.message ?? 'unknown error'}`,
      );
    }
  }
}
