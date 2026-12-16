import { DomainError } from '@vet/contracts';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import {
  cairoDay,
  COMMISSION_TAX_CATEGORY,
  draftStatement,
  issuedPayload,
  monthHasEnded,
  monthToBill,
  type Statement,
} from '../domain/statement.js';
import type {
  EventPublisher,
  NewStatementLine,
  SellerLookup,
  SettingsSource,
  StatementQueue,
  StatementsRepository,
  VatRateSource,
} from './ports.js';

/** What one seller's job did. */
export type IssueOutcome =
  | { readonly kind: 'issued'; readonly statement: Statement }
  | { readonly kind: 'already_issued'; readonly statement: Statement }
  /** No line of the seller waits for a statement. */
  | { readonly kind: 'nothing_to_bill' }
  /** The platform's own store, whose sales the platform collects itself, or a seller that does not exist. */
  | { readonly kind: 'not_billed' };

export interface QueuedRun {
  readonly month: string;
  /** The sellers queued: those with lines waiting for a statement. */
  readonly sellers: number;
}

/**
 * The monthly statement run (architecture doc, "Monthly settlement"). Closed orders' lines arrive
 * through `orders.OrderClosed` and wait on no statement; on the 1st the worker queues one job per
 * seller with lines waiting, and each job issues that seller's statement for the month that ended,
 * so one seller's bad data fails only its own job. A statement is unique per seller and month: a
 * rerun, by the schedule or by staff, issues nothing twice.
 */
export class StatementRun {
  constructor(
    private readonly statements: StatementsRepository,
    private readonly settings: SettingsSource,
    private readonly vat: VatRateSource,
    private readonly sellers: SellerLookup,
    private readonly queue: StatementQueue,
    private readonly uow: UnitOfWork,
    private readonly events: EventPublisher,
  ) {}

  /** Records a closed order's lines for the statements; a line recorded before stays as it is. */
  recordClosedOrder(lines: readonly NewStatementLine[]): Promise<number> {
    return this.uow.run(() => this.statements.recordLines(lines));
  }

  /** The scheduled run on the 1st: queues the Cairo month that just ended. */
  queueEndedMonth(now: Date = new Date()): Promise<QueuedRun> {
    return this.queueMonth(monthToBill(now), now);
  }

  /**
   * Queues one job per seller with lines waiting that closed by the end of `month`; a seller whose
   * job for the month is waiting or running is not queued twice. 422 `commission.month_not_over`
   * for the running month or a later one.
   */
  async queueMonth(month: string, now: Date = new Date()): Promise<QueuedRun> {
    if (!monthHasEnded(month, now)) throw new DomainError('commission.month_not_over', { month });
    const sellerIds = await this.statements.sellersToBill(month);
    for (const sellerId of sellerIds) await this.queue.enqueue({ sellerId, month });
    return { month, sellers: sellerIds.length };
  }

  /**
   * Issues the seller's statement for `month` in one transaction: the lines that closed by the
   * month's end and wait for a statement, their commission summed, VAT at the standard rate of the
   * issue day, due `settlementDueDays` later; the lines join it and `commission.SettlementIssued`
   * is published. A seller with a statement for the month already, or with nothing waiting, gets
   * none; the platform's own store never does.
   */
  async issue(sellerId: string, month: string, now: Date = new Date()): Promise<IssueOutcome> {
    if (!monthHasEnded(month, now)) throw new DomainError('commission.month_not_over', { month });
    const seller = await this.sellers.find(sellerId);
    if (seller === undefined || seller.isPlatform) return { kind: 'not_billed' };
    const [settings, vatPercent] = await Promise.all([
      this.settings.current(),
      this.vat.percentOn(COMMISSION_TAX_CATEGORY, cairoDay(now)),
    ]);
    return this.uow.run(async (): Promise<IssueOutcome> => {
      const existing = await this.statements.findForMonth(sellerId, month);
      if (existing !== undefined) return { kind: 'already_issued', statement: existing };
      const lines = await this.statements.unbilledLines(sellerId, month);
      if (lines.length === 0) return { kind: 'nothing_to_bill' };
      const statement = await this.statements.insert(
        draftStatement({
          sellerId,
          sellerName: seller.name,
          month,
          lines,
          vatPercent: vatPercent ?? null,
          issuedAt: now,
          dueDays: settings.settlementDueDays,
        }),
      );
      if (statement === undefined) {
        const other = await this.statements.findForMonth(sellerId, month);
        if (other === undefined) throw new Error(`No statement of ${sellerId} for ${month}`);
        return { kind: 'already_issued', statement: other };
      }
      const attached = await this.statements.attachLines(
        statement.id,
        lines.map((line) => line.orderLineId),
      );
      if (attached !== lines.length) {
        throw new Error(
          `Statement ${statement.id} took ${String(attached)} of ${String(lines.length)} lines`,
        );
      }
      await this.events.publish({
        type: 'commission.SettlementIssued',
        aggregateType: 'settlement_statement',
        aggregateId: statement.id,
        sequenceNumber: statement.version,
        payload: issuedPayload(statement),
      });
      return { kind: 'issued', statement };
    });
  }
}
