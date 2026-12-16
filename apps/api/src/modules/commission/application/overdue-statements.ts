import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { auditEvent } from '../../../shared/events/audit.js';
import { isPastGrace, overdueAudit, overduePayload } from '../domain/settlement.js';
import { cairoDay } from '../domain/statement.js';
import type {
  EventPublisher,
  SettingsSource,
  StandingsRepository,
  StatementsRepository,
} from './ports.js';

/** Statements looked at per query; the run goes on while a full batch made progress. */
export const OVERDUE_BATCH = 100;

/**
 * Finding unpaid statements (architecture doc, "Monthly settlement": a store unpaid after the due
 * date plus the grace period is suspended). Once a day the worker marks each open statement whose
 * due date and the platform's `settlementGraceDays` have passed as overdue, each in its own
 * transaction, counts the store's overdue statements again and publishes
 * `commission.SettlementOverdue` with that count; Sellers suspends the store from it.
 */
export class OverdueStatements {
  constructor(
    private readonly statements: StatementsRepository,
    private readonly standings: StandingsRepository,
    private readonly settings: SettingsSource,
    private readonly uow: UnitOfWork,
    private readonly events: EventPublisher,
  ) {}

  /** Marks the statements past their grace on the Cairo day of `now`; answers how many. */
  async flag(now: Date = new Date()): Promise<number> {
    const { settlementGraceDays } = await this.settings.current();
    const today = cairoDay(now);
    let flagged = 0;
    for (;;) {
      const ids = await this.statements.pastGrace(today, settlementGraceDays, OVERDUE_BATCH);
      let progress = 0;
      for (const id of ids) {
        if (await this.flagOne(id, today, settlementGraceDays, now)) progress += 1;
      }
      flagged += progress;
      if (ids.length < OVERDUE_BATCH || progress === 0) return flagged;
    }
  }

  /** One statement under its lock: left alone when a payment settled it or the run marked it meanwhile. */
  private flagOne(id: string, today: string, graceDays: number, now: Date): Promise<boolean> {
    return this.uow.run(async () => {
      const before = await this.statements.lock(id);
      if (before?.overdueAt !== null || !isPastGrace(before, today, graceDays)) return false;
      const after = await this.statements.update(id, before.version, { overdueAt: now });
      if (after === undefined) return false;
      const standing = await this.standings.recount(after.sellerId);
      await this.events.publish({
        type: 'commission.SettlementOverdue',
        aggregateType: 'settlement_statement',
        aggregateId: after.id,
        sequenceNumber: after.version,
        payload: overduePayload(after, standing),
      });
      await this.events.publish(
        auditEvent({
          module: 'commission',
          aggregateId: after.id,
          sequenceNumber: after.version,
          record: overdueAudit(after),
        }),
      );
      return true;
    });
  }
}
