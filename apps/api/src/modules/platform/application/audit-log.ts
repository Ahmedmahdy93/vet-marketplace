import type { AuditEntry, AuditFilter } from '../domain/audit-entry.js';
import type { AuditEntriesRepository } from './ports.js';

export interface AuditPage {
  readonly entries: readonly AuditEntry[];
  /** The id to send as `before` for older entries; null on the last page. */
  readonly nextCursor: string | null;
}

/**
 * The audit log: what staff read under `/v1/admin/audit-log`. The AuditRecorded consumer
 * (`infrastructure/on-audit-recorded.ts`) fills it from every module's events.
 */
export class AuditLog {
  constructor(private readonly entries: AuditEntriesRepository) {}

  /** Safe to rerun: the entry's id is the event's. */
  record(entry: AuditEntry): Promise<void> {
    return this.entries.insert(entry);
  }

  async list(filter: AuditFilter, limit: number, before?: string): Promise<AuditPage> {
    const found = await this.entries.list(filter, limit + 1, before);
    const page = found.slice(0, limit);
    const last = page.at(-1);
    return {
      entries: page,
      nextCursor: found.length > limit && last !== undefined ? last.id : null,
    };
  }
}
