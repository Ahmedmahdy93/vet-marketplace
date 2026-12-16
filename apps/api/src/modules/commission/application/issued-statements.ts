import type { Money } from '@vet/money';
import type { StatementsRepository } from './ports.js';

/** What one issued statement billed, as Analytics' nightly check compares it. */
export interface IssuedStatementTotals {
  readonly statementId: string;
  readonly sellerId: string;
  readonly lineCount: number;
  readonly commissionTotal: Money;
  readonly adjustmentsTotal: Money;
}

const PAGE = 500;

/**
 * Commission's own totals of a month's statements, for Analytics' nightly check (architecture doc,
 * "Analytics": monthly commission is checked against statements); bind a port with
 * `useExisting: IssuedStatements`.
 */
export class IssuedStatements {
  constructor(private readonly statements: StatementsRepository) {}

  /** Every statement of the month, `yyyy-mm`, with what it billed. */
  async totalsForMonth(month: string): Promise<readonly IssuedStatementTotals[]> {
    const totals: IssuedStatementTotals[] = [];
    let cursor: string | undefined;
    for (;;) {
      const page = await this.statements.list({ month, cursor, limit: PAGE });
      for (const statement of page.slice(0, PAGE)) {
        totals.push({
          statementId: statement.id,
          sellerId: statement.sellerId,
          lineCount: statement.lineCount,
          commissionTotal: statement.commissionTotal,
          adjustmentsTotal: statement.adjustmentsTotal,
        });
      }
      if (page.length <= PAGE) return totals;
      cursor = page[PAGE - 1]?.id;
    }
  }
}
