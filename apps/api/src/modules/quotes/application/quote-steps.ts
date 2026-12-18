import { DomainError } from '@vet/contracts';
import {
  type CancelCause,
  isDue,
  isOpen,
  type Quote,
  quoteFacts,
  type QuoteRequest,
  type QuoteStatus,
} from '../domain/quote.js';
import type { EventPublisher, QuoteChange, QuotesRepository } from './ports.js';

/** The events of a quote: `quotes.<name>`, one per step, numbered by the quote's version. */
export type QuoteEventName =
  | 'QuoteRequested'
  | 'QuoteSubmitted'
  | 'QuoteDeclined'
  | 'QuoteWithdrawn'
  | 'QuoteAccepted'
  | 'QuoteRejected'
  | 'QuoteExpired'
  | 'QuoteCancelled';

/** The request and every one of its quotes, locked for one step. */
export interface LockedRequest {
  readonly request: QuoteRequest;
  readonly quotes: readonly Quote[];
}

/**
 * What every step on a quote shares: the locks (the request, then all its quotes in id order),
 * the conditional update with its event, and closing the request once no quote waits any more.
 */
export class QuoteSteps {
  constructor(
    private readonly repo: QuotesRepository,
    private readonly events: EventPublisher,
  ) {}

  /** Locks the quote's request and its quotes; 404 when the quote is not there or `owns` says it is not the caller's. */
  async lockFor(
    quoteId: string,
    owns: (quote: Quote) => boolean,
  ): Promise<LockedRequest & { readonly quote: Quote }> {
    const found = await this.repo.findQuote(quoteId);
    if (found === undefined || !owns(found)) throw new DomainError('common.not_found');
    const request = await this.repo.lockRequest(found.requestId);
    if (request === undefined) throw new Error(`Quote ${quoteId} has no request`);
    const quotes = await this.repo.lockQuotesOf(request.id);
    const quote = quotes.find((candidate) => candidate.id === quoteId);
    if (quote === undefined) throw new Error(`Quote ${quoteId} vanished under its lock`);
    return { request, quotes, quote };
  }

  /** Locks a request and its quotes; undefined when there is no such request. */
  async lockRequest(requestId: string): Promise<LockedRequest | undefined> {
    const request = await this.repo.lockRequest(requestId);
    if (request === undefined) return undefined;
    return { request, quotes: await this.repo.lockQuotesOf(request.id) };
  }

  /** The caller's version must be the quote's, and its status one the step starts from. */
  expect(quote: Quote, version: number, from: readonly QuoteStatus[]): void {
    if (quote.version !== version) throw new DomainError('common.version_conflict');
    if (!from.includes(quote.status)) {
      throw new DomainError('quotes.quote_not_open', { status: quote.status });
    }
  }

  /**
   * 409 when the quote's time ran out: it reads expired, so no one may answer, decline, withdraw
   * or reject it any more (`quotes.answer_window_closed` before the store answered,
   * `quotes.quote_expired` after).
   */
  expectNotDue(quote: Quote, request: QuoteRequest, now: Date): void {
    if (!isDue(quote, request, now)) return;
    throw new DomainError(
      quote.status === 'requested' ? 'quotes.answer_window_closed' : 'quotes.quote_expired',
    );
  }

  /** Expires an open quote whose time ran out, as the system (`closed_by` null). */
  async expire(request: QuoteRequest, quote: Quote, now: Date): Promise<Quote> {
    return this.move(
      request,
      quote,
      { status: 'expired', closedAt: now, closedBy: null },
      'QuoteExpired',
      { answered: quote.status === 'submitted' },
      now,
    );
  }

  /**
   * Cancels an open quote for the buyer (`cause`), or expires it when its time already ran out:
   * a quote that reads expired is never cancelled, so its store hears nothing more.
   */
  async cancel(
    request: QuoteRequest,
    quote: Quote,
    cause: CancelCause,
    userId: string,
    now: Date,
  ): Promise<Quote> {
    if (isDue(quote, request, now)) return this.expire(request, quote, now);
    return this.move(
      request,
      quote,
      { status: 'cancelled', closedAt: now, closedBy: userId, cancelledBecause: cause },
      'QuoteCancelled',
      { cancelledBecause: cause },
      now,
    );
  }

  /**
   * One step and its event, carrying the quote's facts and `extra`. The request's version grows
   * with it, so a buyer who closes the request after a store answered unseen gets 409.
   */
  async move(
    request: QuoteRequest,
    quote: Quote,
    change: QuoteChange,
    event: QuoteEventName,
    extra: Record<string, unknown>,
    now: Date,
  ): Promise<Quote> {
    const moved = await this.repo.updateQuote(quote.id, [quote.status], quote.version, change, now);
    if (moved === undefined) throw new DomainError('common.version_conflict');
    await this.repo.touchRequest(request.id);
    await this.publish(request, moved, event, extra);
    return moved;
  }

  async publish(
    request: QuoteRequest,
    quote: Quote,
    event: QuoteEventName,
    extra: Record<string, unknown>,
  ): Promise<void> {
    await this.events.publish({
      type: `quotes.${event}`,
      aggregateType: 'quote',
      aggregateId: quote.id,
      sequenceNumber: quote.version,
      payload: { ...quoteFacts(quote, request), ...extra },
    });
  }

  /** Closes the request when none of `quotes` (their states after the step) waits any more. */
  async closeIfSettled(
    request: QuoteRequest,
    quotes: readonly Quote[],
    now: Date,
  ): Promise<QuoteRequest> {
    if (request.status !== 'open' || quotes.some(isOpen)) return request;
    return (await this.repo.closeRequest(request.id, now)) ?? request;
  }
}

/** `quotes` with `moved` in place of the row it replaces. */
export function withQuote(quotes: readonly Quote[], moved: Quote): readonly Quote[] {
  return quotes.map((quote) => (quote.id === moved.id ? moved : quote));
}
