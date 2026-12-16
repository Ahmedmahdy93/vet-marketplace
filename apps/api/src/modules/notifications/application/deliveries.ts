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
import { type MessageValues, withAmounts, withDates } from '../domain/render.js';
import {
  amountsOf,
  type Channel,
  datesOf,
  messageKind,
  type Template,
  type TemplateTranslation,
} from '../domain/template.js';
import { type Trigger, triggersOf } from '../domain/triggers.js';
import type {
  ChannelSenders,
  ContactLookup,
  DeliveriesRepository,
  DeliveryFilter,
  DeliveryQueue,
  EventPublisher,
  LanguageDirectory,
  OrderLookup,
  OrderParties,
  OrganizationLookup,
  PaymentLookup,
  ProductLookup,
  SellerLookup,
  TemplatesRepository,
} from './ports.js';

export const TEST_MESSAGE_EVENT = 'notifications.TestRequested';
const TEST_TEMPLATE = 'test_message';

/** What the consumer did with an event: the templates it used (none when the event sends nothing) and the rows. */
export interface QueueOutcome {
  readonly templateKeys: readonly string[];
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
    private readonly orders: OrderLookup,
    private readonly payments: PaymentLookup,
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
   * the module sends for (the caller treats that as unrecoverable); an event may send several
   * messages (an order step taken by staff: the buyer's and the seller's) or none, and a
   * template that is off sends nothing.
   */
  async queueForEvent(event: DomainEvent): Promise<QueueOutcome | undefined> {
    const triggers = triggersOf(event);
    if (triggers === undefined) return undefined;
    let recipients = 0;
    const rows: NewDelivery[] = [];
    for (const trigger of triggers) {
      const planned = await this.plan(event, trigger);
      recipients += planned.recipients;
      rows.push(...planned.rows);
    }
    await this.deliveries.insertMany(rows);
    return {
      templateKeys: triggers.map((trigger) => trigger.templateKey),
      recipients,
      queued: rows.filter((row) => row.status === 'queued').length,
      skipped: rows.filter((row) => row.status === 'skipped').length,
    };
  }

  /** One message of an event: a row per person and channel, rendered in each person's language. */
  private async plan(
    event: DomainEvent,
    trigger: Trigger,
  ): Promise<{ readonly recipients: number; readonly rows: readonly NewDelivery[] }> {
    const template = await this.templates.find(trigger.templateKey);
    if (!template?.enabled) return { recipients: 0, rows: [] };
    const order =
      trigger.orderId === undefined ? undefined : await this.orders.find(trigger.orderId);
    const recipients = await this.audience(trigger, order);
    const [contacts, snapshot, values, productNames] = await Promise.all([
      this.contacts.contactsOf(recipients),
      this.languages.snapshot(),
      this.sharedValues(trigger, order),
      this.productNames(trigger),
    ]);
    const kind = messageKind(trigger.templateKey);
    const amounts = amountsOf(kind);
    const dates = datesOf(kind);
    const rows: NewDelivery[] = [];
    for (const userId of recipients) {
      const contact = contacts.get(userId);
      if (contact === undefined) continue; // erased since
      const languages = fallbackOrder(contact.language, snapshot.defaultCode, snapshot.active);
      const translation = pickTranslation(template.translations, languages);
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
          values: withDates(
            withAmounts(withProductName(values, productNames, languages), amounts, languageCode),
            dates,
            languageCode,
          ),
          newId: this.newId,
        }),
      );
    }
    return { recipients: recipients.length, rows };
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
  /**
   * The people a message goes to: the seller's whole team, the organization's owners, or an
   * order's buyer (the member who placed it, or who asked for the quote, while still a member,
   * then the owners, once each).
   */
  private async audience(
    trigger: Trigger,
    order: OrderParties | undefined,
  ): Promise<readonly string[]> {
    if (trigger.audience === 'seller_team') {
      const sellerId = order?.sellerId ?? trigger.sellerId;
      if (sellerId === undefined) return [];
      return (await this.sellers.teamOf(sellerId)).map((member) => member.userId);
    }
    const organizationId = order?.organizationId ?? trigger.organizationId;
    if (organizationId === undefined) return [];
    const members = await this.organizations.membersOf(organizationId);
    const owners = members
      .filter((member) => member.role === 'owner')
      .map((member) => member.userId);
    if (trigger.audience === 'organization_owners') return owners;
    const placedBy = order?.placedBy ?? trigger.buyerUserId;
    const placer =
      placedBy !== undefined && members.some((member) => member.userId === placedBy)
        ? [placedBy]
        : [];
    return [...new Set([...placer, ...owners])];
  }

  /**
   * The values every recipient's text shares: what the event carried, plus what the kind names
   * and the event did not carry, looked up once: the names frozen on the order (else the current
   * names of the store and the organization) and the InstaPay address the order is paid to.
   */
  private async sharedValues(
    trigger: Trigger,
    order: OrderParties | undefined,
  ): Promise<MessageValues> {
    const values: Record<string, string | number> = { ...trigger.values };
    const params = messageKind(trigger.templateKey).params;
    if (params.includes('storeName') && values.storeName === undefined) {
      values.storeName =
        order?.sellerName ??
        (trigger.sellerId === undefined
          ? undefined
          : (await this.sellers.find(trigger.sellerId))?.name) ??
        '';
    }
    if (params.includes('organizationName') && values.organizationName === undefined) {
      values.organizationName =
        order?.organizationName ??
        (trigger.organizationId === undefined
          ? undefined
          : (await this.organizations.find(trigger.organizationId))?.name) ??
        '';
    }
    if (
      params.includes('instapayAddress') &&
      values.instapayAddress === undefined &&
      trigger.orderId !== undefined
    ) {
      values.instapayAddress = (await this.payments.instapayAddressFor(trigger.orderId)) ?? '';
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
  languages: readonly string[],
): MessageValues {
  if (names.length === 0) return values;
  const picked = pickTranslation(names, languages) ?? names[0];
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
