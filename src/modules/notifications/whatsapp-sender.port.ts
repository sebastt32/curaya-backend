export type WhatsAppTemplateMessage = {
  /** E.164 phone, e.g. +573001234567. */
  to: string;
  /** Positional body parameters of the approved template. */
  parameters: string[];
};

/** Sends WhatsApp template messages; returns the provider message id (null when not sent). */
export abstract class WhatsAppSender {
  abstract sendTemplate(
    message: WhatsAppTemplateMessage,
  ): Promise<string | null>;
}
