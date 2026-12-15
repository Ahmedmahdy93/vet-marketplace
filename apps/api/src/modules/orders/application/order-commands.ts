import { DomainError } from '@vet/contracts';
import { auditEvent } from '../../../shared/events/audit.js';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import {
  canMove,
  type ClosingDetails,
  reasonFor,
  type Shipment,
  shipsAfterPayment,
  type ShipmentDetails,
  STATUS_EVENTS,
  statusAudit,
  statusChangedPayload,
  type TargetStatus,
} from '../domain/lifecycle.js';
import type { Order, StatusActorKind } from '../domain/order.js';
import type { EventPublisher, OrdersRepository, PaymentCheck } from './ports.js';

/** Who takes a step, and through which door: the buyer's organization, the seller's team, staff or a job. */
export type OrderSide =
  | { readonly kind: 'buyer'; readonly organizationId: string; readonly userId: string }
  | { readonly kind: 'seller'; readonly sellerId: string; readonly userId: string }
  | { readonly kind: 'staff'; readonly userId: string }
  | { readonly kind: 'system' };

export interface StatusCommand {
  readonly orderId: string;
  /** The version the caller read; a stale one answers 409 `common.version_conflict`. */
  readonly version: number;
  readonly to: TargetStatus;
  readonly reason?: string | null | undefined;
  /** Shipping only: the courier and its tracking number, both optional. */
  readonly shipment?: ShipmentDetails | undefined;
}

const NO_SHIPMENT: ShipmentDetails = { courierName: null, trackingNumber: null };

/**
 * Moving an order through its life (architecture doc, "Order lifecycle"). One step per call, in
 * one transaction: the order must belong to the caller's side (404 otherwise, as if it did not
 * exist), be at the version the caller read (409 `common.version_conflict`) and allow the step
 * for that side (409 `orders.invalid_status_transition`); a step that needs a reason refuses to go
 * without one (422 `orders.reason_required`), and an InstaPay order ships only once Payments has
 * its payment confirmed (409 `orders.payment_not_confirmed`). The status and version move together, the history
 * gets its row, a shipment is recorded when the order ships, and the step's event and its audit
 * record are published with the new version as their sequence. Offers moves the stock on the
 * shipped, rejected, cancelled and delivery-failed events; the closing's event carries the
 * delivery time and the lines' commission, which Commission bills on the month's statement.
 */
export class OrderCommands {
  constructor(
    private readonly orders: OrdersRepository,
    private readonly payments: PaymentCheck,
    private readonly uow: UnitOfWork,
    private readonly events: EventPublisher,
  ) {}

  change(command: StatusCommand, side: OrderSide): Promise<Order> {
    return this.uow.run(async () => {
      const order = await this.orders.find(command.orderId);
      if (order === undefined || !visibleTo(order, side)) {
        throw new DomainError('common.not_found');
      }
      if (order.version !== command.version) throw new DomainError('common.version_conflict');
      const actor: StatusActorKind = side.kind;
      if (!canMove(order.status, command.to, actor)) {
        throw new DomainError('orders.invalid_status_transition', {
          status: order.status,
          to: command.to,
        });
      }
      const reason = reasonFor(command.to, actor, command.reason);
      if (reason === undefined) {
        throw new DomainError('orders.reason_required', {}, [
          { pointer: '/reason', code: 'orders.reason_required' },
        ]);
      }
      if (
        command.to === 'shipped' &&
        shipsAfterPayment(order) &&
        !(await this.payments.isConfirmed(order.id))
      ) {
        throw new DomainError('orders.payment_not_confirmed');
      }
      const updated = await this.orders.updateStatus(
        order.id,
        order.status,
        command.to,
        order.version,
      );
      if (updated === undefined) throw new DomainError('common.version_conflict');
      const change = await this.orders.insertStatusChange({
        orderId: order.id,
        fromStatus: order.status,
        toStatus: command.to,
        actorKind: actor,
        changedBy: side.kind === 'system' ? null : side.userId,
        reason,
      });
      let shipment: Shipment | null = null;
      if (command.to === 'shipped') {
        const details = command.shipment ?? NO_SHIPMENT;
        shipment = await this.orders.insertShipment({
          orderId: order.id,
          courierName: details.courierName,
          trackingNumber: details.trackingNumber,
        });
      }
      const totals = (await this.orders.totalsOf([order.id])).get(order.id);
      if (totals === undefined) throw new Error(`Order ${order.id} has no totals row`);
      const closing = command.to === 'closed' ? await this.closingDetails(order.id) : null;
      await this.events.publish({
        type: STATUS_EVENTS[command.to],
        aggregateType: 'order',
        aggregateId: order.id,
        sequenceNumber: updated.version,
        payload: statusChangedPayload(updated, change, totals, shipment, closing),
      });
      await this.events.publish(
        auditEvent({
          module: 'orders',
          aggregateId: order.id,
          sequenceNumber: updated.version,
          record: statusAudit(change, shipment),
        }),
      );
      return updated;
    });
  }

  /** The delivery time and the lines a closing tells Commission about. */
  private async closingDetails(orderId: string): Promise<ClosingDetails> {
    const delivered = (await this.orders.statusChangesOf(orderId)).findLast(
      (change) => change.toStatus === 'delivered',
    );
    if (delivered === undefined) throw new Error(`Order ${orderId} closes without a delivery`);
    return {
      deliveredAt: delivered.createdAt,
      lines: (await this.orders.linesOf([orderId])).get(orderId) ?? [],
    };
  }
}

function visibleTo(order: Order, side: OrderSide): boolean {
  switch (side.kind) {
    case 'buyer':
      return order.organizationId === side.organizationId;
    case 'seller':
      return order.sellerId === side.sellerId;
    case 'staff':
    case 'system':
      return true;
  }
}
