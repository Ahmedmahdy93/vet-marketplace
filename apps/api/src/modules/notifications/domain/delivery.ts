import { renderTranslation, whatsappValues, type MessageValues } from './render.js';
import type { Channel, Template, TemplateTranslation } from './template.js';

/**
 * A delivery's life: queued by the event consumer, picked up by the relay (enqueued_at),
 * sending while the channel's job holds it, then sent or failed for good. A skipped row says
 * why nothing went out (no address, WhatsApp template not approved), so staff can see it.
 */
export const DELIVERY_STATUSES = ['queued', 'sending', 'sent', 'failed', 'skipped'] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

export function isDeliveryStatus(value: string): value is DeliveryStatus {
  return (DELIVERY_STATUSES as readonly string[]).includes(value);
}

export const SKIP_REASONS = ['no_address', 'whatsapp_not_approved', 'no_translation'] as const;
export type SkipReason = (typeof SKIP_REASONS)[number];

export function isSkipReason(value: string): value is SkipReason {
  return (SKIP_REASONS as readonly string[]).includes(value);
}

export interface Delivery {
  readonly id: string;
  /** The event that caused it; a test message gets an id of its own. */
  readonly eventId: string;
  readonly eventType: string;
  readonly userId: string;
  readonly channel: Channel;
  readonly templateKey: string;
  /** The language the message was rendered in: the person's, or the fallback that existed. */
  readonly languageCode: string;
  /** The email address or phone number; null once the person is erased. */
  readonly recipientAddress: string | null;
  /** Email: the subject. WhatsApp: the template's name at Meta. */
  readonly subject: string | null;
  /** SMS and email: the text. WhatsApp: the template name, Meta's language code and the placeholder values, as JSON. */
  readonly body: string | null;
  readonly status: DeliveryStatus;
  readonly skipReason: SkipReason | null;
  /** The last failure: the provider's error class and words, never the message or the address. */
  readonly error: string | null;
  readonly providerMessageId: string | null;
  readonly attempts: number;
  readonly createdAt: Date;
  readonly enqueuedAt: Date | null;
  readonly sentAt: Date | null;
  readonly failedAt: Date | null;
}

export interface NewDelivery {
  readonly id: string;
  readonly eventId: string;
  readonly eventType: string;
  readonly userId: string;
  readonly channel: Channel;
  readonly templateKey: string;
  readonly languageCode: string;
  readonly recipientAddress: string | null;
  readonly subject: string | null;
  readonly body: string | null;
  readonly status: 'queued' | 'skipped';
  readonly skipReason: SkipReason | null;
}

/** What a WhatsApp delivery's body holds. */
export interface WhatsAppBody {
  readonly templateName: string;
  readonly languageCode: string;
  readonly parameters: readonly string[];
}

export interface Contact {
  readonly email: string | null;
  /** E.164. */
  readonly phone: string | null;
}

/** Where a message on the channel goes for this person, or null when they have no such address. */
export function addressFor(channel: Channel, contact: Contact): string | null {
  return channel === 'email' ? contact.email : contact.phone;
}

/** The address as staff may see it: enough to recognise, not enough to use. */
export function maskAddress(address: string): string {
  const at = address.indexOf('@');
  if (at > 0) return `${address.slice(0, 1)}***@${address.slice(at + 1)}`;
  if (address.length <= 6) return '*'.repeat(address.length);
  return `${address.slice(0, 3)}${'*'.repeat(address.length - 6)}${address.slice(-3)}`;
}

export interface DeliveryPlan {
  readonly eventId: string;
  readonly eventType: string;
  readonly userId: string;
  readonly template: Template;
  /** The channels to use; the template's when left out. */
  readonly channels?: readonly Channel[] | undefined;
  /** The translation the fallback order found for the person, if any. */
  readonly translation: TemplateTranslation | undefined;
  /** The person's language, used when no translation exists. */
  readonly languageCode: string;
  readonly contact: Contact;
  readonly values: MessageValues;
  readonly newId: () => string;
}

/** One row per channel: rendered and queued, or skipped with the reason. Pure, so the consumer's transaction only inserts. */
export function planDeliveries(plan: DeliveryPlan): NewDelivery[] {
  const rows: NewDelivery[] = [];
  const base = {
    eventId: plan.eventId,
    eventType: plan.eventType,
    userId: plan.userId,
    templateKey: plan.template.key,
    languageCode: plan.translation?.languageCode ?? plan.languageCode,
  };
  const skipped = (
    channel: Channel,
    address: string | null,
    skipReason: SkipReason,
  ): NewDelivery => ({
    ...base,
    id: plan.newId(),
    channel,
    recipientAddress: address,
    subject: null,
    body: null,
    status: 'skipped',
    skipReason,
  });
  for (const channel of plan.channels ?? plan.template.channels) {
    const address = addressFor(channel, plan.contact);
    if (address === null) {
      rows.push(skipped(channel, null, 'no_address'));
      continue;
    }
    const translation = plan.translation;
    if (translation === undefined) {
      rows.push(skipped(channel, address, 'no_translation'));
      continue;
    }
    if (channel === 'whatsapp') {
      const whatsapp = translation.whatsapp;
      if (whatsapp?.reviewStatus !== 'approved') {
        rows.push(skipped(channel, address, 'whatsapp_not_approved'));
        continue;
      }
      const body: WhatsAppBody = {
        templateName: whatsapp.templateName,
        languageCode: whatsapp.languageCode,
        parameters: whatsappValues(whatsapp.parameters, plan.values),
      };
      rows.push({
        ...base,
        id: plan.newId(),
        channel,
        recipientAddress: address,
        subject: whatsapp.templateName,
        body: JSON.stringify(body),
        status: 'queued',
        skipReason: null,
      });
      continue;
    }
    const rendered = renderTranslation(translation, base.languageCode, plan.values);
    rows.push({
      ...base,
      id: plan.newId(),
      channel,
      recipientAddress: address,
      subject: channel === 'email' ? rendered.subject : null,
      body: rendered.body,
      status: 'queued',
      skipReason: null,
    });
  }
  return rows;
}
