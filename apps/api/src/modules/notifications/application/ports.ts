import type { UserContact } from '../../identity/index.js';
import type { OrderParties } from '../../orders/index.js';
import type { LanguageSnapshot } from '../../platform/index.js';
import type { MessageSender } from '../../../shared/messaging/index.js';
import type { Delivery, DeliveryStatus, NewDelivery } from '../domain/delivery.js';
import type { Channel, Template, TemplateInput } from '../domain/template.js';

export interface TemplatesRepository {
  /** In key order. */
  list(): Promise<readonly Template[]>;
  find(key: string): Promise<Template | undefined>;
  /**
   * Replaces the channels and translations and bumps `version` when it still equals
   * `expectedVersion`; undefined when it does not.
   */
  update(
    key: string,
    input: TemplateInput & { readonly description?: string | undefined },
    expectedVersion: number,
    now: Date,
  ): Promise<Template | undefined>;
}
export const TEMPLATES_REPOSITORY = Symbol('TemplatesRepository');

export interface DeliveryFilter {
  readonly userId?: string | undefined;
  readonly status?: DeliveryStatus | undefined;
  readonly channel?: Channel | undefined;
  readonly templateKey?: string | undefined;
}

export interface DeliveriesRepository {
  /** A row that exists for the same event, person and channel is left alone (a redelivered event). */
  insertMany(rows: readonly NewDelivery[]): Promise<void>;
  find(id: string): Promise<Delivery | undefined>;
  findMany(ids: readonly string[]): Promise<readonly Delivery[]>;
  /** Newest first; `before` is a delivery id from the previous page. */
  list(filter: DeliveryFilter, limit: number, before?: string): Promise<readonly Delivery[]>;
  /** Queued rows not yet handed to a job, oldest first, locked for the transaction and skipped by other workers. */
  claimQueued(limit: number): Promise<readonly Delivery[]>;
  markEnqueued(ids: readonly string[], now: Date): Promise<void>;
  /** Takes the row for a send attempt: counts the attempt and returns the row, or undefined when it is not waiting to be sent. */
  startSending(id: string): Promise<Delivery | undefined>;
  markSent(id: string, providerMessageId: string | null, now: Date): Promise<void>;
  /** A failed attempt the job will retry: the error is kept and the row waits for the next attempt. */
  markAttemptFailed(id: string, error: string): Promise<void>;
  /** The last attempt failed: final until staff retry. */
  markFailed(id: string, error: string, now: Date): Promise<void>;
  /** Staff retry of a failed row: queued again and waiting for the relay. */
  requeue(id: string): Promise<Delivery | undefined>;
  /** Erasure: the address and the text of every message to the person go; returns how many rows changed. */
  clearForUser(userId: string): Promise<number>;
}
export const DELIVERIES_REPOSITORY = Symbol('DeliveriesRepository');

/** Identity's contact details (`ContactDirectory`). */
export interface ContactLookup {
  contactsOf(userIds: readonly string[]): Promise<ReadonlyMap<string, UserContact>>;
}
export const CONTACT_LOOKUP = Symbol('ContactLookup');

/** Sellers' `SellerDirectory`: the store name and the team. */
export interface SellerLookup {
  find(sellerId: string): Promise<{ readonly name: string } | undefined>;
  teamOf(sellerId: string): Promise<readonly { readonly userId: string; readonly role: string }[]>;
}
export const SELLER_LOOKUP = Symbol('SellerLookup');

/** Organizations' `OrganizationDirectory`: the name and the members. */
export interface OrganizationLookup {
  find(organizationId: string): Promise<{ readonly name: string } | undefined>;
  membersOf(
    organizationId: string,
  ): Promise<readonly { readonly userId: string; readonly role: string }[]>;
}
export const ORGANIZATION_LOOKUP = Symbol('OrganizationLookup');

export type { OrderParties };

/** Orders' `OrderDirectory`: who an order concerns and the names frozen on it. */
export interface OrderLookup {
  find(orderId: string): Promise<OrderParties | undefined>;
}
export const ORDER_LOOKUP = Symbol('OrderLookup');

/** Payments' `OrderPayments`: the InstaPay address an order is paid to, null for cash on delivery. */
export interface PaymentLookup {
  instapayAddressFor(orderId: string): Promise<string | null>;
}
export const PAYMENT_LOOKUP = Symbol('PaymentLookup');

/** Catalog's `CatalogProducts`: the product's name in every language it has. Throws `common.not_found`. */
export interface ProductLookup {
  get(productId: string): Promise<{
    readonly translations: readonly { readonly languageCode: string; readonly name: string }[];
  }>;
}
export const PRODUCT_LOOKUP = Symbol('ProductLookup');

/** Platform's `Languages`: which languages exist and which a template must have. */
export interface LanguageDirectory {
  snapshot(): Promise<LanguageSnapshot>;
}
export const LANGUAGE_DIRECTORY = Symbol('LanguageDirectory');

export interface EventPublisher {
  publish(input: {
    readonly type: string;
    readonly aggregateType: string;
    readonly aggregateId: string;
    readonly sequenceNumber: number;
    readonly payload: Record<string, unknown>;
  }): Promise<string>;
}
export const EVENT_PUBLISHER = Symbol('EventPublisher');

/** One sender per channel (`shared/messaging`), each behind its own breaker. */
export type ChannelSenders = Readonly<Record<Channel, MessageSender>>;
export const CHANNEL_SENDERS = Symbol('ChannelSenders');

/** Hands a queued delivery to the channel's job in the worker. */
export interface DeliveryQueue {
  enqueue(delivery: Delivery, enqueuedAt: Date): Promise<void>;
}
export const DELIVERY_QUEUE = Symbol('DeliveryQueue');
