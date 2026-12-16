import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { isDue, isOpen } from '../domain/quote.js';
import type { QuotesRepository } from './ports.js';
import { type QuoteSteps, withQuote } from './quote-steps.js';

/** Quotes one run expires at most; the next run takes the rest. */
export const EXPIRY_BATCH = 200;

/**
 * The clock's side of quotes (the worker's `quotes.expire` job): a quote the store did not answer
 * by the request's `answer_by`, or the buyer did not accept by its `valid_until`, expires as the
 * system with `quotes.QuoteExpired`, and its request closes once no quote waits any more. Each
 * quote runs in its own transaction under its request's lock; one someone moved meanwhile is left
 * as it is.
 */
export class QuoteExpiry {
  constructor(
    private readonly repo: QuotesRepository,
    private readonly steps: QuoteSteps,
    private readonly uow: UnitOfWork,
  ) {}

  async expireDue(now: Date = new Date()): Promise<number> {
    const due = await this.repo.due(now, EXPIRY_BATCH);
    let expired = 0;
    for (const { quoteId, requestId } of due) {
      const moved = await this.uow.run(async () => {
        const locked = await this.steps.lockRequest(requestId);
        const quote = locked?.quotes.find((candidate) => candidate.id === quoteId);
        if (locked === undefined || quote === undefined) return false;
        if (!isOpen(quote) || !isDue(quote, locked.request, now)) return false;
        const done = await this.steps.move(
          locked.request,
          quote,
          { status: 'expired', closedAt: now, closedBy: null },
          'QuoteExpired',
          { answered: quote.status === 'submitted' },
          now,
        );
        await this.steps.closeIfSettled(locked.request, withQuote(locked.quotes, done), now);
        return true;
      });
      if (moved) expired += 1;
    }
    return expired;
  }
}
