import { Injectable, Logger } from '@nestjs/common';
import { UnrecoverableError } from 'bullmq';
import {
  AuditRecordSchema,
  type DomainEvent,
  type EventHandler,
  Subscribes,
} from '../../../shared/events/index.js';
import { AuditLog } from '../application/audit-log.js';

/**
 * Every module's `<module>.AuditRecorded` lands here (architecture doc, "Modules and boundaries":
 * Platform's audit log is an outbox consumer). The worker runs it in one transaction with the
 * consumer's processed_events row, and the entry's id is the event's, so a redelivery changes
 * nothing. A payload that is not an audit record cannot be fixed by retrying.
 */
@Injectable()
@Subscribes({ consumer: 'platform', events: ['*.AuditRecorded'] })
export class OnAuditRecorded implements EventHandler {
  private readonly logger = new Logger(OnAuditRecorded.name);

  constructor(private readonly auditLog: AuditLog) {}

  async handle(event: DomainEvent): Promise<void> {
    const parsed = AuditRecordSchema.safeParse(event.payload);
    if (!parsed.success) {
      throw new UnrecoverableError(
        `${event.type} ${event.id} is not an audit record: ${parsed.error.issues
          .map((issue) => `${issue.path.join('.')} ${issue.message}`)
          .join('; ')}`,
      );
    }
    await this.auditLog.record({
      id: event.id,
      actorId: event.actor?.userId ?? null,
      ...parsed.data,
      requestId: event.requestContext?.requestId ?? null,
      occurredAt: new Date(event.occurredAt),
    });
    this.logger.log({
      msg: 'audit entry recorded',
      eventId: event.id,
      action: parsed.data.action,
      entityType: parsed.data.entityType,
    });
  }
}
