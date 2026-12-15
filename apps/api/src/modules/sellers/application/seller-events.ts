import { auditEvent } from '../../../shared/events/audit.js';
import type { FlatDiff } from '../../../shared/events/flat-diff.js';
import { type DeliveryZone, type Seller, sellerEventPayload } from '../domain/seller.js';
import type { DeliveryZonesRepository, EventPublisher } from './ports.js';

/** What the audit log keeps of one change: the fields, and their values before and after. */
export interface AuditDiff {
  readonly changedFields: readonly string[];
  readonly before: Readonly<Record<string, unknown>> | null;
  readonly after: Readonly<Record<string, unknown>> | null;
}

/**
 * How this module publishes (architecture doc, "Modules and boundaries"): every seller event
 * carries the seller's whole state under the seller's version as sequence number, so Offers'
 * read copy can apply the latest one alone; the audit event sits beside it with the same number.
 */
export class SellerEvents {
  constructor(
    private readonly events: EventPublisher,
    private readonly zones: DeliveryZonesRepository,
  ) {}

  /**
   * Publishes `type` with the seller's state; reads the delivery zones unless given. `extra`
   * rides beside the state (a suspension's reason, which the seller's team is told). Returns the zones.
   */
  async state(
    type: string,
    seller: Seller,
    zones?: readonly DeliveryZone[],
    extra: Record<string, unknown> = {},
  ): Promise<readonly DeliveryZone[]> {
    const current = zones ?? (await this.zones.list(seller.id));
    await this.events.publish({
      type,
      aggregateType: 'seller',
      aggregateId: seller.id,
      sequenceNumber: seller.version,
      payload: { ...sellerEventPayload(seller, current), ...extra },
    });
    return current;
  }

  /** A team event: ids and roles only. */
  async team(type: string, seller: Seller, payload: Record<string, unknown>): Promise<void> {
    await this.events.publish({
      type,
      aggregateType: 'seller',
      aggregateId: seller.id,
      sequenceNumber: seller.version,
      payload: { sellerId: seller.id, ...payload },
    });
  }

  /** The audit log entry of a change, numbered like the change's own event. */
  async audit(seller: Seller, action: string, diff: AuditDiff | FlatDiff): Promise<void> {
    await this.events.publish(
      auditEvent({
        module: 'sellers',
        aggregateId: seller.id,
        sequenceNumber: seller.version,
        record: {
          action,
          entityType: 'sellers.seller',
          entityId: seller.id,
          changedFields: diff.changedFields,
          before: diff.before,
          after: diff.after,
        },
      }),
    );
  }
}
