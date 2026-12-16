import { DomainError } from '@vet/contracts';
import {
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
