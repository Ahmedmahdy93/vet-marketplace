import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { type CheckResult, statementGaps, storeGaps } from '../domain/reconciliation.js';
import { addDays, cairoDay, monthBefore } from '../domain/report-period.js';
import type {
  FactsRepository,
  FailureReporter,
  OrderTotalsSource,
  ReportsRepository,
  StatementTotalsSource,
} from './ports.js';

/**
 * The nightly check (architecture doc, "Analytics": daily totals against Orders, monthly
 * commission against statements, Sentry told of any gap). It compares the Cairo day before the
 * run, the orders placed and the orders closed, store by store, and the statements of the month
 * before it, statement by statement, then keeps each comparison in
 * `analytics.reconciliation_runs`, which staff read at `GET /v1/admin/analytics/status`.
 */
export class NightlyCheck {
  constructor(
    private readonly facts: FactsRepository,
    private readonly reports: ReportsRepository,
    private readonly orders: OrderTotalsSource,
    private readonly statements: StatementTotalsSource,
    private readonly uow: UnitOfWork,
    private readonly reporter: FailureReporter,
  ) {}

  async run(now: Date = new Date()): Promise<readonly CheckResult[]> {
    const today = cairoDay(now);
    const yesterday = addDays(today, -1);
    const results = [
      await this.placed(yesterday),
      await this.closed(yesterday),
      await this.billed(monthBefore(today)),
    ];
    for (const result of results) {
      await this.uow.run(() => this.reports.recordRun(result));
      if (result.gaps.length > 0) {
        this.reporter.report(
          new Error(
            `Analytics differs from its source on ${result.checkKind} ${result.period}: ${String(result.gaps.length)} gap(s)`,
          ),
          { kind: 'analytics.reconcile' },
        );
      }
    }
    return results;
  }

  async placed(day: string): Promise<CheckResult> {
    const [expected, found] = await Promise.all([
      this.orders.placedOn(day),
      this.facts.placedOn(day),
    ]);
    return { checkKind: 'placed_orders', period: day, ...storeGaps(expected, found) };
  }

  async closed(day: string): Promise<CheckResult> {
    const [expected, found] = await Promise.all([
      this.orders.closedOn(day),
      this.facts.closedOn(day),
    ]);
    return { checkKind: 'closed_orders', period: day, ...storeGaps(expected, found) };
  }

  async billed(month: string): Promise<CheckResult> {
    const [expected, found] = await Promise.all([
      this.statements.totalsForMonth(month),
      this.facts.statementsOf(month),
    ]);
    return { checkKind: 'statements', period: month, ...statementGaps(expected, found) };
  }
}
