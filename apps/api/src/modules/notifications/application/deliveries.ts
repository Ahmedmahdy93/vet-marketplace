import { DomainError } from '@vet/contracts';
import { fallbackOrder, pickTranslation } from '@vet/i18n';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { auditEvent } from '../../../shared/events/audit.js';
import type { DomainEvent } from '../../../shared/events/envelope.js';
import { type OutboundMessage, scrubProviderText } from '../../../shared/messaging/index.js';
import {
  addressFor,
  type Delivery,
  type NewDelivery,
  planDeliveries,
  type WhatsAppBody,
} from '../domain/delivery.js';
import type { MessageValues } from '../domain/render.js';
import { type Channel, type Template, type TemplateTranslation } from '../domain/template.js';
import { type Trigger, triggerOf } from '../domain/triggers.js';
import type {
  ChannelSenders,
  ContactLookup,
  DeliveriesRepository,
  DeliveryFilter,
  DeliveryQueue,
  EventPublisher,
  LanguageDirectory,
  OrganizationLookup,
  ProductLookup,
  SellerLookup,
  TemplatesRepository,
} from './ports.js';

export const TEST_MESSAGE_EVENT = 'notifications.TestRequested';
const TEST_TEMPLATE = 'test_message';

/** What the consumer did with an event. */
export interface QueueOutcome {
  readonly templateKey: string;
  readonly recipients: number;
  readonly queued: number;
  readonly skipped: number;
}

export interface DeliveryPage {
  readonly deliveries: readonly Delivery[];
  /** The id to send as `before` for older rows; null on the last page. */
  readonly nextCursor: string | null;
}

export interface SendOptions {
  /** The last attempt the job gets: a failure is final. */
  readonly final: boolean;
}

/** The error as the delivery row keeps it: class and words, never the message or the address. */
export function errorText(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${scrubProviderText(error.message, 400)}`;
  return scrubProviderText(String(error), 400);
}

/**
 * Deliveries: the consumer queues one row per person and channel for an event (in its
 * transaction, so a redelivered event adds nothing), the relay hands queued rows to the
 * channel's job, and the job sends through the provider and records what happened. Staff
 * send test messages, read the log and retry failures (architecture doc, "Core tables").
 */
export class Deliveries {
  constructor(
    private readonly templates: TemplatesRepository,
    private readonly deliveries: DeliveriesRepository,
    private readonly contacts: ContactLookup,
    private readonly sellers: SellerLookup,
    private readonly organizations: OrganizationLookup,
    private readonly products: ProductLookup,
    private readonly languages: LanguageDirectory,
    private readonly senders: ChannelSenders,
    private readonly queue: DeliveryQueue,
    private readonly uow: UnitOfWork,
    private readonly events: EventPublisher,
    private readonly newId: () => string,
  ) {}

  /**
   * Called by the event consumer inside its transaction. Undefined when the event is not one
   * the module sends for (the caller treats that as unrecoverable) or when the template is off.
   */
  async queueForEvent(event: DomainEvent): Promise<QueueOutcome | undefined> {
    const trigger = triggerOf(event);
    if (trigger === undefined) return undefined;
    const template = await this.templates.find(trigger.templateKey);
    if (!template?.enabled) {
      return { templateKey: trigger.templateKey, recipients: 0, queued: 0, skipped: 0 };
    }
    const recipients = await this.audience(trigger);
    const [contacts, snapshot, values, productNames] = await Promise.all([
      this.contacts.contactsOf(recipients),
      this.languages.snapshot(),
      this.sharedValues(trigger),
      this.productNames(trigger),
    ]);
    const rows: NewDelivery[] = [];
    for (const userId of recipients) {
      const contact = contacts.get(userId);
      if (contact === undefined) continue; // erased since
      const order = fallbackOrder(contact.language, snapshot.defaultCode, snapshot.active);
      const translation = pickTranslation(template.translations, order);
      const languageCode = translation?.languageCode ?? contact.language;
      rows.push(
        ...planDeliveries({
          eventId: event.id,
          eventType: event.type,
          userId,
          template,
          translation,
          languageCode,
          contact,
          values: withProductName(values, productNames, order),
          newId: this.newId,
        }),
      );
    }
    await this.deliveries.insertMany(rows);
    return {
      templateKey: template.key,
      recipients: recipients.length,
      queued: rows.filter((row) => row.status === 'queued').length,
      skipped: rows.filter((row) => row.status === 'skipped').length,
    };
  }

  /**
   * A staff test (the Phase 6 exit check: a message reaches a person in their language). The
   * person's own channels unless some are named; a named channel the person has no address for
   * is 422 `notifications.no_address_for_channel`. Returns the rows, queued or skipped.
   */
  async sendTestMessage(
    userId: string,
    channels: readonly Channel[] | undefined,
    now: Date = new Date(),
  ): Promise<readonly Delivery[]> {
    const [contact, template, snapshot] = await Promise.all([
      this.contacts.contactsOf([userId]).then((map) => map.get(userId)),
      this.templates.find(TEST_TEMPLATE),
      this.languages.snapshot(),
    ]);
    if (contact === undefined) throw new DomainError('common.not_found');
    if (template === undefined) throw new Error(`The ${TEST_TEMPLATE} template is missing`);
    const chosen = channels ?? template.channels;
    for (const channel of chosen) {
      if (channels !== undefined && addressFor(channel, contact) === null) {
        throw new DomainError('notifications.no_address_for_channel', { channel });
      }
    }
    const order = fallbackOrder(contact.language, snapshot.defaultCode, snapshot.active);
    const translation = pickTranslation(template.translations, order);
    const eventId = this.newId();
    const rows = chosen.flatMap((channel) =>
      planDeliveries({
        eventId,
        eventType: TEST_MESSAGE_EVENT,
        userId,
        template,
        channels: [channel],
        translation,
        languageCode: translation?.languageCode ?? contact.language,
        contact,
        values: { channel },
        newId: this.newId,
      }),
    );
    return this.uow.run(async () => {
      await this.deliveries.insertMany(rows);
      await this.events.publish(
        auditEvent({
          module: 'notifications',
          aggregateId: eventId,
          sequenceNumber: 1,
          record: {
            action: 'test_message.sent',
            entityType: 'notifications.delivery',
            entityId: eventId,
            changedFields: ['channels'],
            before: null,
            after: {
              userId,
              channels: rows.map((row) => row.channel).join(','),
              languageCode: rows[0]?.languageCode ?? contact.language,
              requestedAt: now.toISOString(),
            },
          },
        }),
      );
      return this.deliveries.findMany(rows.map((row) => row.id));
    });
  }

  /** One pass of the relay: hands queued rows to the channel jobs. Returns how many. */
  async relayOnce(limit = 100, now: Date = new Date()): Promise<number> {
    return this.uow.run(async () => {
      const rows = await this.deliveries.claimQueued(limit);
      if (rows.length === 0) return 0;
      for (const row of rows) await this.queue.enqueue(row, now);
      await this.deliveries.markEnqueued(
        rows.map((row) => row.id),
        now,
      );
      return rows.length;
    });
  }

  /**
   * The channel job: sends one delivery through the provider, outside any transaction. A
   * failure is recorded and rethrown, so BullMQ retries; on the last attempt it is final.
   */
  async send(deliveryId: string, options: SendOptions): Promise<'sent' | 'skipped'> {
    const delivery = await this.uow.run(() => this.deliveries.startSending(deliveryId));
    if (delivery === undefined) return 'skipped';
    const message = outboundMessage(delivery);
    if (message === undefined) {
      await this.uow.run(() =>
        this.deliveries.markFailed(deliveryId, 'Recipient erased before sending', new Date()),
      );
      return 'skipped';
    }
    try {
      const result = await this.senders[delivery.channel].send(message);
      await this.uow.run(() =>
        this.deliveries.markSent(deliveryId, result.providerMessageId, new Date()),
      );
      return 'sent';
    } catch (error) {
      const text = errorText(error);
      await this.uow.run(() =>
        options.final
          ? this.deliveries.markFailed(deliveryId, text, new Date())
          : this.deliveries.markAttemptFailed(deliveryId, text),
      );
      throw error;
    }
  }

  async get(id: string): Promise<Delivery> {
    const delivery = await this.deliveries.find(id);
    if (delivery === undefined) throw new DomainError('common.not_found');
    return delivery;
  }

  async list(filter: DeliveryFilter, limit: number, before?: string): Promise<DeliveryPage> {
    const found = await this.deliveries.list(filter, limit + 1, before);
    const page = found.slice(0, limit);
    const last = page.at(-1);
    return {
      deliveries: page,
      nextCursor: found.length > limit && last !== undefined ? last.id : null,
    };
  }

  /** Staff: a failed delivery goes back to the queue. 409 `notifications.delivery_not_failed` otherwise. */
  async retry(id: string): Promise<Delivery> {
    return this.uow.run(async () => {
      const current = await this.get(id);
      if (current.status !== 'failed') {
        throw new DomainError('notifications.delivery_not_failed', { status: current.status });
      }
      const requeued = await this.deliveries.requeue(id);
      if (requeued === undefined) throw new DomainError('common.not_found');
      return requeued;
    });
  }

  /** Erasure: called by the consumer in its transaction. */
  eraseUser(userId: string): Promise<number> {
    return this.deliveries.clearForUser(userId);
  }

  /** Who the event is for: a seller's whole team, or an organization's owners. */
  private async audience(trigger: Trigger): Promise<readonly string[]> {
    if (trigger.sellerId !== undefined) {
      return (await this.sellers.teamOf(trigger.sellerId)).map((member) => member.userId);
    }
    if (trigger.organizationId !== undefined) {
      return (await this.organizations.membersOf(trigger.organizationId))
        .filter((member) => member.role === 'owner')
        .map((member) => member.userId);
    }
    return [];
  }

  /** The values every recipient's text shares: what the event carried, plus names looked up once. */
  private async sharedValues(trigger: Trigger): Promise<MessageValues> {
    const values: Record<string, string | number> = { ...trigger.values };
    if (trigger.sellerId !== undefined && values.storeName === undefined) {
      values.storeName = (await this.sellers.find(trigger.sellerId))?.name ?? '';
    }
    if (trigger.organizationId !== undefined && values.organizationName === undefined) {
      values.organizationName = (await this.organizations.find(trigger.organizationId))?.name ?? '';
    }
    return values;
  }

  /** The product's name in every language it has, for the recipient's fallback order. */
  private async productNames(
    trigger: Trigger,
  ): Promise<readonly { readonly languageCode: string; readonly name: string }[]> {
    if (trigger.productId === undefined) return [];
    try {
      return (await this.products.get(trigger.productId)).translations;
    } catch (error) {
      if (error instanceof DomainError && error.code === 'common.not_found') return [];
      throw error;
    }
  }
}

function withProductName(
  values: MessageValues,
  names: readonly { readonly languageCode: string; readonly name: string }[],
  order: readonly string[],
): MessageValues {
  if (names.length === 0) return values;
  const picked = pickTranslation(names, order) ?? names[0];
  return { ...values, productName: picked?.name ?? '' };
}

/** The message a delivery row stands for; undefined once the recipient was erased. */
export function outboundMessage(delivery: Delivery): OutboundMessage | undefined {
  if (delivery.recipientAddress === null || delivery.body === null) return undefined;
  switch (delivery.channel) {
    case 'email':
      return {
        channel: 'email',
        to: delivery.recipientAddress,
        subject: delivery.subject ?? '',
        text: delivery.body,
      };
    case 'sms':
      return { channel: 'sms', to: delivery.recipientAddress, text: delivery.body };
    case 'whatsapp': {
      const body = JSON.parse(delivery.body) as WhatsAppBody;
      return {
        channel: 'whatsapp',
        to: delivery.recipientAddress,
        templateName: body.templateName,
        languageCode: body.languageCode,
        parameters: body.parameters,
      };
    }
  }
}

/** For the module file: the translation a person gets, by the fallback order. Exported for tests. */
export function translationFor(
  template: Template,
  language: string,
  defaultCode: string,
  active: readonly string[],
): TemplateTranslation | undefined {
  return pickTranslation(template.translations, fallbackOrder(language, defaultCode, active));
}
