import { z } from 'zod';
import type { PublishInput } from './module-outbox.js';

/** The event every module publishes for its audit log entries: `<module>.AuditRecorded`. */
export const AUDIT_EVENT_NAME = 'AuditRecorded';

/**
 * The aggregate type of every audit event. The change's own event (say `platform.FeatureToggled`)
 * numbers the aggregate's versions; the audit event sits beside it under this type with the same
 * aggregate id and sequence number, so the two never clash in the outbox.
 */
export const AUDIT_AGGREGATE_TYPE = 'audit';

const NAME_PATTERN = /^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/;
const MODULE_PATTERN = /^[a-z]+$/;

/**
 * What a module records when a person changes something staff may need to trace later
 * (architecture doc, "Data protection": the audit log records who changed what). `before` and
 * `after` hold the changed fields only, and never personal values: the publishing module masks
 * or leaves out names, phones, emails, addresses and document contents.
 */
export interface AuditRecord {
  /** `<entity>.<verb>` in the module's words, such as `settings.updated`. */
  readonly action: string;
  /** `<module>.<entity>`, such as `platform.settings` or `organizations.organization`. */
  readonly entityType: string;
  /** The entity's id as the module's API shows it: a uuid, or a key such as a switch's. */
  readonly entityId: string;
  readonly changedFields: readonly string[];
  readonly before: Readonly<Record<string, unknown>> | null;
  readonly after: Readonly<Record<string, unknown>> | null;
}

/** The payload of an AuditRecorded event; Platform's consumer validates it before writing a row. */
export const AuditRecordSchema: z.ZodType<AuditRecord> = z.object({
  action: z.string().regex(NAME_PATTERN),
  entityType: z.string().regex(NAME_PATTERN),
  entityId: z.string().min(1),
  changedFields: z.array(z.string().min(1)),
  before: z.record(z.string(), z.unknown()).nullable(),
  after: z.record(z.string(), z.unknown()).nullable(),
});

export interface AuditEventInput {
  /** The publishing module's schema name: the prefix of the event type. */
  readonly module: string;
  /** The changed aggregate's id (a uuid) and its version after the change: one audit event per change. */
  readonly aggregateId: string;
  readonly sequenceNumber: number;
  readonly record: AuditRecord;
}

/**
 * The outbox input of an audit event. A use case publishes it through its module's outbox port in
 * the same transaction as the change, right after the change's own event:
 *
 *   await this.events.publish(auditEvent({ module: 'platform', aggregateId, sequenceNumber, record }));
 */
export function auditEvent(input: AuditEventInput): PublishInput<Record<string, unknown>> {
  if (!MODULE_PATTERN.test(input.module)) {
    throw new Error(`${input.module} is not a module name`);
  }
  const type = `${input.module}.${AUDIT_EVENT_NAME}`;
  const record = AuditRecordSchema.parse(input.record);
  return {
    type,
    aggregateType: AUDIT_AGGREGATE_TYPE,
    aggregateId: input.aggregateId,
    sequenceNumber: input.sequenceNumber,
    payload: {
      action: record.action,
      entityType: record.entityType,
      entityId: record.entityId,
      changedFields: [...record.changedFields],
      before: record.before,
      after: record.after,
    },
  };
}
