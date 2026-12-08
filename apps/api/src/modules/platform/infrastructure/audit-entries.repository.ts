import type { Selectable } from 'kysely';
import type { ModuleDatabase } from '../../../shared/database/module-database.js';
import type { AuditEntriesRepository } from '../application/ports.js';
import type { AuditEntry, AuditFilter } from '../domain/audit-entry.js';
import type { AuditEntries, DB, Json } from './database.types.js';

/** jsonb holds what the event carried: an object or null. Anything else reads as null. */
function asRecord(value: Json | null): Readonly<Record<string, unknown>> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value : null;
}

function toEntry(row: Selectable<AuditEntries>): AuditEntry {
  return {
    id: row.id,
    actorId: row.actorId,
    action: row.action,
    entityType: row.entityType,
    entityId: row.entityId,
    changedFields: row.changedFields,
    before: asRecord(row.before),
    after: asRecord(row.after),
    requestId: row.requestId,
    occurredAt: row.occurredAt,
  };
}

export class KyselyAuditEntriesRepository implements AuditEntriesRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async insert(entry: AuditEntry): Promise<void> {
    await this.db.query
      .insertInto('auditEntries')
      .values({
        id: entry.id,
        actorId: entry.actorId,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId,
        changedFields: [...entry.changedFields],
        before: entry.before === null ? null : JSON.stringify(entry.before),
        after: entry.after === null ? null : JSON.stringify(entry.after),
        requestId: entry.requestId,
        occurredAt: entry.occurredAt,
      })
      .onConflict((conflict) => conflict.column('id').doNothing())
      .execute();
  }

  /** Newest first by id: a UUIDv7 orders by time, so the cursor is the last id of the page before. */
  async list(filter: AuditFilter, limit: number, before?: string): Promise<readonly AuditEntry[]> {
    let query = this.db.query
      .selectFrom('auditEntries')
      .selectAll()
      .orderBy('id', 'desc')
      .limit(limit);
    if (filter.entityType !== undefined) query = query.where('entityType', '=', filter.entityType);
    if (filter.entityId !== undefined) query = query.where('entityId', '=', filter.entityId);
    if (filter.actorId !== undefined) query = query.where('actorId', '=', filter.actorId);
    if (before !== undefined) query = query.where('id', '<', before);
    return (await query.execute()).map(toEntry);
  }
}
