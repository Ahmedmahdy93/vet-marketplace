import type { FirstTouch, ServerEventName, ServerEvents } from '@vet/analytics-events';

/**
 * The server events PostHog receives (architecture doc, "Analytics": orders reach PostHog only as
 * server events, without amounts; the sink asks Identity before each one; erasure deletes the
 * person). Each row is keyed by the domain event's id, which PostHog also receives as the event's
 * uuid, so a resend after a lost answer is dropped there.
 */

export type SinkKind = 'capture' | 'delete_person';

/** Why a row was not sent. */
export type SkipReason = 'no_consent' | 'erased' | 'sink_off';

/** A server event to send, as the projector queues it. */
export interface SinkCapture<Name extends ServerEventName = ServerEventName> {
  readonly eventId: string;
  readonly event: Name;
  /** The person's user id: PostHog's distinct id, the same one the browser identifies with. */
  readonly distinctId: string;
  readonly properties: ServerEvents[Name];
  readonly occurredAt: Date;
}

/** A person to delete from PostHog with their events, after `identity.UserErased`. */
export interface SinkDeletion {
  readonly eventId: string;
  readonly distinctId: string;
  readonly occurredAt: Date;
}

/** A row the relay sends. */
export type SinkDelivery =
  | ({ readonly kind: 'capture' } & SinkCapture)
  | ({ readonly kind: 'delete_person' } & SinkDeletion);

/** A pending row as the relay reads it, with the tries it already used. */
export type PendingSinkEvent = SinkDelivery & { readonly attempts: number };

/**
 * PostHog refused the request itself (400, 413 or 422): sending it again cannot help, so the row
 * fails for good and someone looks at it.
 */
export class SinkRefusedError extends Error {
  override readonly name = 'SinkRefusedError';
}

/** Tries after which Sentry hears that a row still could not be sent; the relay keeps trying. */
export const SINK_REPORT_AFTER_ATTEMPTS = 10;

/** Rows sent per run; a run also ends at the first failure that is not a refusal. */
export const SINK_BATCH = 100;

/** Finished rows are deleted after 30 days. */
export const SINK_RETENTION_DAYS = 30;

/** What Identity's `identity.UserRegistered` gives the sink. */
export interface RegisteredUser {
  readonly userId: string;
  readonly method: string;
  readonly platform: string;
  readonly language: string;
  readonly firstTouch: FirstTouch | null;
}

export function userRegisteredProperties(user: RegisteredUser): ServerEvents['user_registered'] {
  return {
    method: user.method,
    platform: user.platform,
    language: user.language,
    first_touch_source: user.firstTouch?.source ?? null,
    first_touch_medium: user.firstTouch?.medium ?? null,
    first_touch_campaign: user.firstTouch?.campaign ?? null,
    first_touch_referrer_domain: user.firstTouch?.referrerDomain ?? null,
  };
}

/** What `checkout.CheckoutCompleted` gives the sink: ids and counts, never the totals it carries. */
export interface CompletedCheckout {
  readonly checkoutId: string;
  readonly organizationId: string;
  readonly lineCount: number;
  readonly orders: readonly { readonly paymentMethod: string }[];
}

export function checkoutCompletedProperties(
  checkout: CompletedCheckout,
): ServerEvents['checkout_completed'] {
  return {
    checkout_id: checkout.checkoutId,
    organization_id: checkout.organizationId,
    order_count: checkout.orders.length,
    line_count: checkout.lineCount,
    payment_methods: checkout.orders.map((order) => order.paymentMethod),
  };
}

/** What `quotes.QuoteAccepted` gives the sink: ids and counts, never the total it carries. */
export interface AcceptedQuote {
  readonly quoteId: string;
  readonly requestId: string;
  readonly organizationId: string;
  readonly sellerId: string;
  readonly orderId: string;
  readonly paymentMethod: string;
  readonly lineCount: number;
}

export function quoteAcceptedProperties(quote: AcceptedQuote): ServerEvents['quote_accepted'] {
  return {
    quote_id: quote.quoteId,
    quote_request_id: quote.requestId,
    organization_id: quote.organizationId,
    seller_id: quote.sellerId,
    order_id: quote.orderId,
    payment_method: quote.paymentMethod,
    line_count: quote.lineCount,
  };
}
