import { Logger } from '@nestjs/common';
import {
  WhatsAppSender,
  WhatsAppTemplateMessage,
} from './whatsapp-sender.port.js';

type FetchFn = typeof fetch;

export type WhatsAppConfig = {
  token?: string;
  phoneNumberId?: string;
  templateName?: string;
  language: string;
};

/** WhatsApp Cloud API adapter (template messages). Logs instead of sending without credentials. */
export class WhatsAppCloudSender extends WhatsAppSender {
  private readonly logger = new Logger('WhatsApp');

  constructor(
    private readonly config: WhatsAppConfig,
    private readonly fetchFn: FetchFn = fetch,
  ) {
    super();
  }

  get enabled(): boolean {
    return !!(
      this.config.token &&
      this.config.phoneNumberId &&
      this.config.templateName
    );
  }

  async sendTemplate({
    to,
    parameters,
  }: WhatsAppTemplateMessage): Promise<string | null> {
    if (!this.enabled) {
      this.logger.log(`[whatsapp disabled] template to ***${to.slice(-4)}`);
      return null;
    }
    const response = await this.fetchFn(
      `https://graph.facebook.com/v21.0/${this.config.phoneNumberId}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.config.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: to.replace(/^\+/, ''),
          type: 'template',
          template: {
            name: this.config.templateName,
            language: { code: this.config.language },
            components: [
              {
                type: 'body',
                parameters: parameters.map((text) => ({ type: 'text', text })),
              },
            ],
          },
        }),
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!response.ok)
      throw new Error(`WhatsApp send failed with status ${response.status}`);
    const result = (await response.json()) as { messages?: { id: string }[] };
    return result.messages?.[0]?.id ?? null;
  }
}
