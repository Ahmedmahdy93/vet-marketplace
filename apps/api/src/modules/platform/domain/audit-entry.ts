/**
 * One row of the audit log: an AuditRecorded event as Platform keeps it (see "Core tables" in
 * the architecture doc). `before` and `after` carry the changed fields only and never personal
 * values; the publishing module masked them.
 */
export interface AuditEntry {
  /** The event's id, a UUIDv7, so entries order by time. */
  readonly id: string;
  /** The user who made the change; null when the system did. */
  readonly actorId: string | null;
  /** `<entity>.<verb>`, such as `settings.updated`. */
  readonly action: string;
  /** `<module>.<entity>`, such as `platform.settings`. */
  readonly entityType: string;
  readonly entityId: string;
  readonly changedFields: readonly string[];
  readonly before: Readonly<Record<string, unknown>> | null;
  readonly after: Readonly<Record<string, unknown>> | null;
  /** The request that made the change, to find its log lines. */
  readonly requestId: string | null;
  readonly occurredAt: Date;
}

export interface AuditFilter {
  readonly entityType?: string | undefined;
  readonly entityId?: string | undefined;
  readonly actorId?: string | undefined;
}
