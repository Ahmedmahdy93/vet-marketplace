/**
 * What goes out to people (architecture doc, "Adapters": notification channels implement one
 * interface). Identity sends sign-in codes and reset codes through it; Notifications sends
 * everything else. A message carries an address and text only: no ids, so a provider learns
 * nothing about the platform's data beyond what the person reads.
 */
export const MESSAGE_CHANNELS = ['sms', 'whatsapp', 'email'] as const;
export type MessageChannel = (typeof MESSAGE_CHANNELS)[number];

export function isMessageChannel(value: string): value is MessageChannel {
  return (MESSAGE_CHANNELS as readonly string[]).includes(value);
}

export interface EmailMessage {
  readonly channel: 'email';
  readonly to: string;
  readonly subject: string;
  readonly text: string;
}

export interface SmsMessage {
  readonly channel: 'sms';
  /** E.164. */
  readonly to: string;
  readonly text: string;
}

/**
 * WhatsApp sends Meta-approved templates only: the template's name, the language code Meta
 * uses (`ar_EG`, `en_US`) and the values of its placeholders, in order.
 */
export interface WhatsAppMessage {
  readonly channel: 'whatsapp';
  /** E.164. */
  readonly to: string;
  readonly templateName: string;
  readonly languageCode: string;
  readonly parameters: readonly string[];
}

export type OutboundMessage = EmailMessage | SmsMessage | WhatsAppMessage;

export interface SendResult {
  /** The provider's id of the message, for its logs; null when it gives none. */
  readonly providerMessageId: string | null;
}

/**
 * Sends one message, or throws. Callers give it a signal that fires at their time limit
 * (5 s in a request, the channel job's policy in the worker) and decide what a failure means.
 */
export interface MessageSender {
  send(message: OutboundMessage, signal?: AbortSignal): Promise<SendResult>;
}

/** No provider is set up for the channel (`EMAIL_PROVIDER`, `SMS_PROVIDER`, `WHATSAPP_PROVIDER`). */
export class ProviderUnavailableError extends Error {
  constructor(readonly channel: MessageChannel) {
    super(`No ${channel} provider is set up`);
    this.name = 'ProviderUnavailableError';
  }
}

/** The provider answered with an error; `detail` carries its code and words, never the message or the address. */
export class ProviderError extends Error {
  constructor(
    readonly channel: MessageChannel,
    readonly detail: string,
  ) {
    super(`${channel} provider error: ${detail}`);
    this.name = 'ProviderError';
  }
}

/** Runs of seven or more digits could be a phone number; a provider's words never carry one into our logs. */
export function scrubProviderText(text: string, max = 300): string {
  return text
    .replace(/\d{7,}/gu, '…')
    .replace(/\s+/gu, ' ')
    .trim()
    .slice(0, max);
}
