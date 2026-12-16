import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { type FlushResult, isCountedVisit, viewCounterDays } from '../domain/browsing.js';
import { cairoDay } from '../domain/report-period.js';
import type { BrowsingRepository, ViewCounter } from './ports.js';

export type ViewOutcome = 'counted' | 'bot' | 'not_counted';

/**
 * Product page views (architecture doc, "Analytics": `POST /v1/product-views` is anonymous, reads
 * and sets no cookies or tokens, is rate limited and drops known bots; it sums views in Redis
 * before writing daily rows). A view is one increment of the product's field in the Cairo day's
 * counter; nothing about the visitor is kept. Counting never fails the beacon: when Redis is
 * unreachable the view is lost (`not_counted`, which the route logs).
 */
export class ProductViews {
  constructor(private readonly counter: ViewCounter) {}

  async record(
    productId: string,
    userAgent: string | undefined,
    now: Date = new Date(),
  ): Promise<ViewOutcome> {
    if (!isCountedVisit(userAgent)) return 'bot';
    try {
      await this.counter.increment(cairoDay(now), productId);
      return 'counted';
    } catch {
      return 'not_counted';
    }
  }
}

export interface FlushRun {
  readonly flushes: number;
  readonly products: number;
  readonly views: number;
  readonly droppedViews: number;
}

/**
 * The worker job `analytics.views_flush`, every five minutes: seals the counters of the last
 * three Cairo days, then adds each sealed counter to `analytics.product_view_counts` in its own
 * transaction with its flush row, and only then forgets it in Redis. A run that stops half way
 * leaves sealed counters the next run finds; one the database already has is only forgotten.
 * Redis is never called inside a transaction.
 */
export class ViewFlush {
  constructor(
    private readonly counter: ViewCounter,
    private readonly browsing: BrowsingRepository,
    private readonly uow: UnitOfWork,
  ) {}

  async run(now: Date = new Date()): Promise<FlushRun> {
    await this.counter.seal(viewCounterDays(now));
    const batches = await this.counter.sealed();
    const total = { flushes: 0, products: 0, views: 0, droppedViews: 0 };
    for (const batch of batches) {
      const result: FlushResult | undefined = await this.uow.run(() =>
        this.browsing.applyViewFlush(batch),
      );
      await this.counter.release(batch);
      if (result === undefined) continue;
      total.flushes += 1;
      total.products += result.products;
      total.views += result.views;
      total.droppedViews += result.droppedViews;
    }
    return total;
  }
}
