import type { Language } from '@vet/i18n';
import { Money } from '@vet/money';

/** Products one request asks a price for, at most. */
export const MAX_REQUEST_ITEMS = 20;
/** Stores one request goes to, at most. */
export const MAX_REQUEST_SELLERS = 5;
/** Packs of one product a request or a quote names, at most. */
export const MAX_QUANTITY = 100_000;
/** How long the stores have to answer a request. */
export const ANSWER_DAYS = 7;
/** How far ahead a quote may stay valid. */
export const MAX_VALIDITY_DAYS = 30;
export const MAX_NOTE_LENGTH = 1000;
export const MAX_REASON_LENGTH = 500;

const DAY_MS = 24 * 60 * 60 * 1000;

/** A request is open while one of its quotes waits for the store or for the buyer. */
export const REQUEST_STATUSES = ['open', 'closed'] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

/**
 * A quote's life (spec: "seller replies with a quote valid for a set time, which the buyer can turn
 * into an order"): requested until the store answers; submitted (and submitted again with new
 * prices) or declined; a submitted quote is withdrawn by the store, accepted or rejected by the
 * buyer, or expires. A quote expires too when the store did not answer in time, and is cancelled
 * when the buyer closes the request or accepts another store's quote.
 */
export const QUOTE_STATUSES = [
  'requested',
  'submitted',
  'declined',
  'withdrawn',
  'accepted',
  'rejected',
  'expired',
  'cancelled',
] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];

export const CANCEL_CAUSES = ['request_cancelled', 'another_quote_accepted'] as const;
export type CancelCause = (typeof CANCEL_CAUSES)[number];

/** What the reader of a quote may do now. */
export const QUOTE_ACTIONS = ['submit', 'decline', 'withdraw', 'accept', 'reject'] as const;
export type QuoteAction = (typeof QUOTE_ACTIONS)[number];

export const PAYMENT_METHODS = ['cod', 'instapay'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export function isRequestStatus(value: string): value is RequestStatus {
  return (REQUEST_STATUSES as readonly string[]).includes(value);
}

export function isQuoteStatus(value: string): value is QuoteStatus {
  return (QUOTE_STATUSES as readonly string[]).includes(value);
}

export function isCancelCause(value: string): value is CancelCause {
  return (CANCEL_CAUSES as readonly string[]).includes(value);
}

export interface QuoteRequest {
  readonly id: string;
  /** What people say on the phone, from 1001. */
  readonly number: string;
  readonly organizationId: string;
  /** The buyer's name when it asked, which the stores read. */
  readonly organizationName: string;
  /** The member who asked: the buyer's messages go to them and the owners. */
  readonly requestedBy: string;
  /** One of the organization's addresses; the order copies it. */
  readonly addressId: string;
  /** The address's governorate: every quote prices delivery there. */
  readonly regionCode: string;
  readonly note: string | null;
  readonly noteLanguage: Language | null;
  readonly status: RequestStatus;
  /** When the stores' time to answer ends. */
  readonly answerBy: Date;
  readonly closedAt: Date | null;
  readonly version: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface RequestItem {
  readonly id: string;
  readonly requestId: string;
  readonly position: number;
  readonly productId: string;
  readonly quantity: number;
}

export interface Quote {
  readonly id: string;
  readonly requestId: string;
  readonly organizationId: string;
  readonly sellerId: string;
  /** The store name the buyer saw when it asked. */
  readonly sellerName: string;
  readonly status: QuoteStatus;
  /** How many times the store answered; 0 until it does. Its lines are the current revision's. */
  readonly revision: number;
  readonly validUntil: Date | null;
  readonly deliveryFee: Money | null;
  readonly sellerNote: string | null;
  readonly sellerNoteLanguage: Language | null;
  readonly submittedAt: Date | null;
  readonly submittedBy: string | null;
  /** When it stopped waiting for anyone. */
  readonly closedAt: Date | null;
  /** Who stopped it; null for the system (expiry). */
  readonly closedBy: string | null;
  /** The store's words for declining, or the buyer's for rejecting. */
  readonly reason: string | null;
  readonly cancelledBecause: CancelCause | null;
  /** The order an accepted quote became. */
  readonly orderId: string | null;
  readonly version: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface QuoteLine {
  readonly quoteId: string;
  readonly revision: number;
  readonly requestItemId: string;
  readonly position: number;
  /** The store's own offer on the product: the order reserves its stock. */
  readonly offerId: string;
  readonly productId: string;
  readonly quantity: number;
  /** The price per pack the store quotes. */
  readonly unitPrice: Money;
  /** The offer's own price for that many packs when it was quoted. */
  readonly listUnitPrice: Money;
  readonly createdAt: Date;
}

export interface QuoteTotals {
  readonly linesTotal: Money;
  readonly deliveryFee: Money;
  /** Lines plus delivery: what an order from the quote costs, as quoted. */
  readonly total: Money;
}

/** A quote still waits for the store (requested) or for the buyer (submitted). */
export function isOpen(quote: Pick<Quote, 'status'>): boolean {
  return quote.status === 'requested' || quote.status === 'submitted';
}

/** When the stores' time to answer a request made at `createdAt` ends. */
export function answerByFrom(createdAt: Date): Date {
  return new Date(createdAt.getTime() + ANSWER_DAYS * DAY_MS);
}

/** Whether an open quote's time ran out: the store did not answer, or the buyer did not accept. */
export function isDue(
  quote: Pick<Quote, 'status' | 'validUntil'>,
  request: Pick<QuoteRequest, 'answerBy'>,
  now: Date,
): boolean {
  if (quote.status === 'requested') return now.getTime() >= request.answerBy.getTime();
  if (quote.status === 'submitted') {
    return quote.validUntil !== null && now.getTime() >= quote.validUntil.getTime();
  }
  return false;
}

/** The status a reader sees: an open quote whose time ran out reads expired before the job marks it. */
export function effectiveStatus(
  quote: Pick<Quote, 'status' | 'validUntil'>,
  request: Pick<QuoteRequest, 'answerBy'>,
  now: Date,
): QuoteStatus {
  return isDue(quote, request, now) ? 'expired' : quote.status;
}

/** A quote may stay valid until a time after now and at most `MAX_VALIDITY_DAYS` ahead. */
export function isValidUntilAllowed(validUntil: Date, now: Date): boolean {
  const ahead = validUntil.getTime() - now.getTime();
  return ahead > 0 && ahead <= MAX_VALIDITY_DAYS * DAY_MS;
}

/** Pounds with at most two decimals. */
export function hasPiastres(amount: Money): boolean {
  return amount.round().eq(amount);
}

/** What the store may do with its quote now. */
export function sellerActions(
  quote: Pick<Quote, 'status' | 'validUntil'>,
  request: Pick<QuoteRequest, 'answerBy'>,
  now: Date,
): readonly QuoteAction[] {
  if (isDue(quote, request, now)) return [];
  if (quote.status === 'requested') return ['submit', 'decline'];
  if (quote.status === 'submitted') return ['submit', 'withdraw'];
  return [];
}

/** What the buyer may do with a quote now: accept or reject a submitted one while it is valid. */
export function buyerActions(
  quote: Pick<Quote, 'status' | 'validUntil'>,
  request: Pick<QuoteRequest, 'answerBy'>,
  now: Date,
): readonly QuoteAction[] {
  if (quote.status !== 'submitted' || isDue(quote, request, now)) return [];
  return ['accept', 'reject'];
}

export function lineTotal(line: Pick<QuoteLine, 'unitPrice' | 'quantity'>): Money {
  return line.unitPrice.times(BigInt(line.quantity));
}

/** The quote's totals as quoted; null until the store answered. */
export function totalsOf(
  quote: Pick<Quote, 'deliveryFee'>,
  lines: readonly Pick<QuoteLine, 'unitPrice' | 'quantity'>[],
): QuoteTotals | null {
  if (quote.deliveryFee === null) return null;
  const linesTotal = lines.reduce((total, line) => total.plus(lineTotal(line)), Money.zero());
  return { linesTotal, deliveryFee: quote.deliveryFee, total: linesTotal.plus(quote.deliveryFee) };
}

/**
 * The price per pack an order from a quote charges: the quoted price, or the offer's own price
 * for that many packs when the store has since lowered it below the quote, so accepting a quote
 * never costs more than ordering the same packs from the store's page.
 */
export function orderUnitPrice(
  quoted: Money,
  current: Money,
): { readonly unitPrice: Money; readonly quoteWins: boolean } {
  return current.lt(quoted)
    ? { unitPrice: current, quoteWins: false }
    : { unitPrice: quoted, quoteWins: true };
}

/** What every quote event carries: ids, numbers, the store's name and where the quote stands. */
export function quoteFacts(quote: Quote, request: QuoteRequest): Record<string, unknown> {
  return {
    quoteId: quote.id,
    requestId: request.id,
    requestNumber: request.number,
    organizationId: request.organizationId,
    requestedBy: request.requestedBy,
    sellerId: quote.sellerId,
    sellerName: quote.sellerName,
    status: quote.status,
    revision: quote.revision,
  };
}
