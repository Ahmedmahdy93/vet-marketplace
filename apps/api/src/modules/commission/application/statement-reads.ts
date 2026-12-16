import { DomainError } from '@vet/contracts';
import type { Statement, StatementLine } from '../domain/statement.js';
import type { StatementFilter, StatementsRepository } from './ports.js';

export interface StatementView {
  readonly statement: Statement;
  /** Oldest closing first. */
  readonly lines: readonly StatementLine[];
}

export interface StatementPage {
  readonly items: readonly Statement[];
  /** The id to pass as `cursor` for the next page; null on the last one. */
  readonly nextCursor: string | null;
}

/**
 * Reading statements: staff across every seller, a seller's team its own store's (spec, "Seller
 * features", Finance: the monthly statement with the rate and calculation of every order line).
 */
export class StatementReads {
  constructor(private readonly statements: StatementsRepository) {}

  async list(filter: StatementFilter): Promise<StatementPage> {
    const rows = await this.statements.list(filter);
    const items = rows.slice(0, filter.limit);
    const last = items.at(-1);
    return {
      items,
      nextCursor: rows.length > filter.limit && last !== undefined ? last.id : null,
    };
  }

  /**
   * One statement with its lines. 404 `common.not_found` for an unknown statement and, when
   * `sellerId` is given, for another seller's, as if it did not exist.
   */
  async find(statementId: string, sellerId?: string): Promise<StatementView> {
    const statement = await this.statements.find(statementId);
    if (statement === undefined || (sellerId !== undefined && statement.sellerId !== sellerId)) {
      throw new DomainError('common.not_found');
    }
    return { statement, lines: await this.statements.linesOf(statement.id) };
  }
}
