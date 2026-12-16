import { DomainError } from '@vet/contracts';
import { Money } from '@vet/money';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import type { Adjustment } from '../domain/settlement.js';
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
  AdjustmentsRepository,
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
  /** No line, claim credit or correction of the seller waits for a statement. */
  | { readonly kind: 'nothing_to_bill' }
  /** The platform's own store, whose sales the platform collects itself, or a seller that does not exist. */
  | { readonly kind: 'not_billed' };

export interface QueuedRun {
  readonly month: string;
  /** The sellers queued: those with lines, claim credits or corrections waiting for a statement. */
  readonly sellers: number;
}

/**
 * The monthly statement run (architecture doc, "Monthly settlement"). Closed orders' lines arrive
 * through `orders.OrderClosed` and wait on no statement, as do claim credits and corrections; on
 * the 1st the worker queues one job per seller with something waiting, and each job issues that
 * seller's statement for the month that ended, so one seller's bad data fails only its own job. A
 * statement is unique per seller and month: a rerun, by the schedule or by staff, issues nothing
 * twice.
 */
export class StatementRun {
  constructor(
    private readonly statements: StatementsRepository,
    private readonly adjustments: AdjustmentsRepository,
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
   * Queues one job per seller with lines that closed by the end of `month`, or claim credits or
   * corrections recorded by then, waiting; a seller whose job for the month is waiting or running
   * is not queued twice. 422 `commission.month_not_over` for the running month or a later one.
   */
  async queueMonth(month: string, now: Date = new Date()): Promise<QueuedRun> {
    if (!monthHasEnded(month, now)) throw new DomainError('commission.month_not_over', { month });
    const sellerIds = await this.statements.sellersToBill(month);
    for (const sellerId of sellerIds) await this.queue.enqueue({ sellerId, month });
    return { month, sellers: sellerIds.length };
  }

  /**
   * Issues the seller's statement for `month` in one transaction: the lines that closed by the
   * month's end and the adjustments recorded by then that wait for a statement, their commission
   * and amounts summed, VAT at the standard rate of the issue day on both, due
   * `settlementDueDays` later; they join it and `commission.SettlementIssued` is published. Credits
   * that pass the commission leave the statement at zero and the rest is carried to the next one.
   * A seller with a statement for the month already, or with nothing waiting but carried credit,
   * gets none; the platform's own store never does.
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
      const adjustments = await this.adjustments.waiting(sellerId, month);
      // Carried credit alone waits for the seller's next sale or correction.
      if (lines.length === 0 && adjustments.every((item) => item.kind === 'carried_credit')) {
        return { kind: 'nothing_to_bill' };
      }
      const draft = draftStatement({
        sellerId,
        sellerName: seller.name,
        month,
        lines,
        adjustments,
        vatPercent: vatPercent ?? null,
        issuedAt: now,
        dueDays: settings.settlementDueDays,
      });
      const statement = await this.statements.insert(draft);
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
      const taken = await this.attachAdjustments(statement.id, adjustments);
      if (draft.carriedCredit.gt(Money.zero())) {
        taken.push(...(await this.carry(sellerId, statement.id, draft.carriedCredit)));
      }
      await this.events.publish({
        type: 'commission.SettlementIssued',
        aggregateType: 'settlement_statement',
        aggregateId: statement.id,
        sequenceNumber: statement.version,
        payload: issuedPayload(
          statement,
          taken.map((adjustment) => ({
            id: adjustment.id,
            kind: adjustment.kind,
            amount: adjustment.amount,
            claimId: adjustment.claim?.claimId ?? null,
          })),
          lines.map((line) => line.orderLineId),
        ),
      });
      return { kind: 'issued', statement };
    });
  }

  private async attachAdjustments(
    statementId: string,
    adjustments: readonly Adjustment[],
  ): Promise<Adjustment[]> {
    const attached = await this.adjustments.attach(
      statementId,
      adjustments.map((adjustment) => adjustment.id),
    );
    if (attached !== adjustments.length) {
      throw new Error(
        `Statement ${statementId} took ${String(attached)} of ${String(adjustments.length)} adjustments`,
      );
    }
    return [...adjustments];
  }

  /**
   * Carries the credit a statement could not use: a positive row on it, which brings it to zero,
   * and a negative row that waits for the seller's next statement. Answers the row on it.
   */
  private async carry(sellerId: string, statementId: string, credit: Money): Promise<Adjustment[]> {
    const out = await this.adjustments.insert({
      sellerId,
      kind: 'carried_credit',
      amount: credit,
      reason: null,
      claim: null,
      carriedFromStatementId: null,
      recordedBy: null,
      statementId,
    });
    const into = await this.adjustments.insert({
      sellerId,
      kind: 'carried_credit',
      amount: credit.negated(),
      reason: null,
      claim: null,
      carriedFromStatementId: statementId,
      recordedBy: null,
      statementId: null,
    });
    if (out === undefined || into === undefined) {
      throw new Error(`The credit of statement ${statementId} was not carried`);
    }
    return [out];
  }
}
