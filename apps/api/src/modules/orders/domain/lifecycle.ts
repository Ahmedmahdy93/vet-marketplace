import type { AuditRecord } from '../../../shared/events/audit.js';
import {
  MAX_REASON_LENGTH,
  type Order,
  type OrderLine,
  type OrderStatus,
  type OrderTotals,
  type StatusActorKind,
  type StatusChange,
} from './order.js';

/**
 * An order's life after checkout (architecture doc, "Order lifecycle"; spec, "Order flow"): the
 * seller accepts or rejects it, ships it, then marks it delivered or not delivered; the buyer may
 * cancel it until it ships, the seller may cancel one it accepted, and a job closes a delivered
 * order once the claim window has passed. Staff can take any step but the closing on someone's
 * behalf from the orders desk, always with a reason. Each step names who may take it.
 */
export const TARGET_STATUSES = [
  'accepted',
  'rejected',
  'shipped',
  'delivered',
  'delivery_failed',
  'cancelled',
  'closed',
] as const satisfies readonly OrderStatus[];
export type TargetStatus = (typeof TARGET_STATUSES)[number];

/** The statuses staff may set by hand: every step but the closing, which only the job takes. */
export const MANUAL_STATUSES = [
  'accepted',
  'rejected',
  'shipped',
  'delivered',
  'delivery_failed',
  'cancelled',
] as const satisfies readonly TargetStatus[];
export type ManualStatus = (typeof MANUAL_STATUSES)[number];

export interface Transition {
  readonly from: OrderStatus;
  readonly to: TargetStatus;
  readonly actors: readonly StatusActorKind[];
}

export const TRANSITIONS: readonly Transition[] = [
  { from: 'placed', to: 'accepted', actors: ['seller', 'staff'] },
  { from: 'placed', to: 'rejected', actors: ['seller', 'staff'] },
  // The seller turns down a new order by rejecting it; cancelling is for one it accepted.
  { from: 'placed', to: 'cancelled', actors: ['buyer', 'staff'] },
  { from: 'accepted', to: 'shipped', actors: ['seller', 'staff'] },
  { from: 'accepted', to: 'cancelled', actors: ['buyer', 'seller', 'staff'] },
  { from: 'shipped', to: 'delivered', actors: ['seller', 'staff'] },
  { from: 'shipped', to: 'delivery_failed', actors: ['seller', 'staff'] },
  { from: 'delivered', to: 'closed', actors: ['system'] },
];

export function isTargetStatus(value: string): value is TargetStatus {
  return (TARGET_STATUSES as readonly string[]).includes(value);
}

export function canMove(from: OrderStatus, to: TargetStatus, actor: StatusActorKind): boolean {
  return TRANSITIONS.some(
    (transition) =>
      transition.from === from && transition.to === to && transition.actors.includes(actor),
  );
}

/** The steps `actor` may take from `from`, in the order of TARGET_STATUSES. */
export function nextStatuses(
  from: OrderStatus,
  actor: StatusActorKind,
  awaitingPayment = false,
): TargetStatus[] {
  return TARGET_STATUSES.filter(
    (to) => canMove(from, to, actor) && !(to === 'shipped' && awaitingPayment),
  );
}

/**
 * Whether the order's shipping waits for its payment (architecture doc, "Payments": an InstaPay
 * order ships only once its payment is confirmed): an InstaPay order not shipped yet. Cash on
 * delivery is paid at the door.
 */
export function shipsAfterPayment(order: Order): boolean {
  return (
    order.paymentMethod === 'instapay' && (order.status === 'placed' || order.status === 'accepted')
  );
}

/**
 * Whether a step carries a reason. The other side reads it: a rejection, a failed delivery and a
 * seller's cancellation must say why, a buyer may say why it cancels, and every change staff
 * make by hand says why for the audit log. Accepting, shipping, delivering and closing carry none.
 */
export type ReasonRule = 'required' | 'optional' | 'none';

export function reasonRule(to: TargetStatus, actor: StatusActorKind): ReasonRule {
  if (actor === 'staff') return 'required';
  if (actor === 'system') return 'none';
  if (to === 'rejected' || to === 'delivery_failed') return 'required';
  if (to === 'cancelled') return actor === 'buyer' ? 'optional' : 'required';
  return 'none';
}

/**
 * The reason to store: trimmed, null when the rule wants none or the caller gave none; undefined
 * when a required one is missing or too long, which the caller answers with 422.
 */
export function reasonFor(
  to: TargetStatus,
  actor: StatusActorKind,
  given: string | null | undefined,
): string | null | undefined {
  const rule = reasonRule(to, actor);
  if (rule === 'none') return null;
  const reason = given?.trim() ?? '';
  if (reason.length > MAX_REASON_LENGTH) return undefined;
  if (reason === '') return rule === 'required' ? undefined : null;
  return reason;
}

/** The event each step publishes; `orders.OrderPlaced` is the placing's. */
export const STATUS_EVENTS: Readonly<Record<TargetStatus, string>> = {
  accepted: 'orders.OrderAccepted',
  rejected: 'orders.OrderRejected',
  shipped: 'orders.OrderShipped',
  delivered: 'orders.OrderDelivered',
  delivery_failed: 'orders.OrderDeliveryFailed',
  cancelled: 'orders.OrderCancelled',
  closed: 'orders.OrderClosed',
};

/** What a seller says about a shipment; a seller that delivers itself has neither. */
export interface ShipmentDetails {
  readonly courierName: string | null;
  readonly trackingNumber: string | null;
}

export const MAX_COURIER_NAME_LENGTH = 100;

/** Visible ASCII with inner spaces, 1 to 100 characters: what couriers print; the database CHECK agrees. */
export const TRACKING_NUMBER_PATTERN = /^[!-~]([ -~]{0,98}[!-~])?$/;

export interface Shipment extends ShipmentDetails {
  readonly id: string;
  readonly orderId: string;
  /** When the order was marked shipped. */
  readonly createdAt: Date;
}

/**
 * Late orders (spec, "Orders desk": flags for orders not accepted or not shipped on time). An
 * order is late to accept once it waited for the seller longer than the settings allow, and late
 * to ship once the longest lead time of its lines, at least a day, has passed since it was placed.
 */
export const OVERDUE_KINDS = ['not_accepted', 'not_shipped'] as const;
export type OverdueKind = (typeof OVERDUE_KINDS)[number];

export function isOverdueKind(value: string): value is OverdueKind {
  return (OVERDUE_KINDS as readonly string[]).includes(value);
}

/** The status an order sits in while its flag of that kind is open. */
export const OVERDUE_STATUS: Readonly<Record<OverdueKind, OrderStatus>> = {
  not_accepted: 'placed',
  not_shipped: 'accepted',
};

/** Shipping is due a day after placing at the earliest, even for offers that promise the same day. */
export const MIN_SHIP_DAYS = 1;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export function acceptDueAt(placedAt: Date, acceptHours: number): Date {
  return new Date(placedAt.getTime() + acceptHours * HOUR_MS);
}

export function shipDueAt(placedAt: Date, leadTimeDays: number): Date {
  return new Date(placedAt.getTime() + Math.max(leadTimeDays, MIN_SHIP_DAYS) * DAY_MS);
}

/** A delivered order closes once the claim window after its delivery has passed. */
export function closeDueAt(deliveredAt: Date, claimWindowDays: number): Date {
  return new Date(deliveredAt.getTime() + claimWindowDays * DAY_MS);
}

/** The latest delivery whose claim window has passed at `now`: closeDueAt(deliveredBy(now, d), d) is now. */
export function deliveredBy(now: Date, claimWindowDays: number): Date {
  return new Date(now.getTime() - claimWindowDays * DAY_MS);
}

export interface OverdueFlag {
  readonly id: string;
  readonly orderId: string;
  readonly kind: OverdueKind;
  readonly dueAt: Date;
  readonly raisedAt: Date;
}

/** The flag that is still open: raised for the status the order is in now. */
export function openFlag(
  order: Pick<Order, 'status'>,
  flags: readonly OverdueFlag[],
): OverdueFlag | null {
  return flags.find((flag) => OVERDUE_STATUS[flag.kind] === order.status) ?? null;
}

/**
 * What the closing adds to `orders.OrderClosed` for the monthly statements (architecture doc,
 * "Monthly settlement"): when the order was delivered, and every line's price, total and
 * commission (percent, amount and the promo period or agreement that set it) as the order froze
 * them, so Commission bills and explains each line without asking Orders.
 */
export interface ClosingDetails {
  readonly deliveredAt: Date;
  readonly lines: readonly OrderLine[];
}

function closingPayload(closing: ClosingDetails): Record<string, unknown> {
  return {
    deliveredAt: closing.deliveredAt.toISOString(),
    lines: closing.lines.map((line) => ({
      lineId: line.id,
      productId: line.productId,
      quantity: line.quantity,
      unitPrice: line.unitPrice.toJSON(),
      lineTotal: line.lineTotal.toJSON(),
      commissionPercent: line.commissionPercent.toJSON(),
      commissionAmount: line.commissionAmount.toJSON(),
      commissionSource: { kind: line.commissionSource.kind, id: line.commissionSource.id },
    })),
  };
}

/**
 * The payload of a step's event: ids, codes and amounts, the store name, the reason the other
 * side reads and the courier's details; the closing adds the delivery time and the lines'
 * commission. Never the address or the buyer's people.
 */
export function statusChangedPayload(
  order: Order,
  change: StatusChange,
  totals: OrderTotals,
  shipment: Shipment | null,
  closing: ClosingDetails | null = null,
): Record<string, unknown> {
  return {
    orderId: order.id,
    number: order.number,
    checkoutId: order.checkoutId,
    organizationId: order.organizationId,
    sellerId: order.sellerId,
    sellerName: order.sellerName,
    sellerIsPlatform: order.sellerIsPlatform,
    paymentMethod: order.paymentMethod,
    fromStatus: change.fromStatus,
    status: change.toStatus,
    actorKind: change.actorKind,
    reason: change.reason,
    changedAt: change.createdAt.toISOString(),
    totalDue: totals.totalDue.toJSON(),
    commissionTotal: totals.commissionTotal.toJSON(),
    ...(shipment === null
      ? {}
      : { courierName: shipment.courierName, trackingNumber: shipment.trackingNumber }),
    ...(closing === null ? {} : closingPayload(closing)),
  };
}

/** The payload of `orders.OrderOverdue`, the reminder a flag sends once. */
export function overduePayload(order: Order, flag: OverdueFlag): Record<string, unknown> {
  return {
    flagId: flag.id,
    orderId: order.id,
    number: order.number,
    organizationId: order.organizationId,
    sellerId: order.sellerId,
    sellerName: order.sellerName,
    sellerIsPlatform: order.sellerIsPlatform,
    kind: flag.kind,
    status: order.status,
    dueAt: flag.dueAt.toISOString(),
    raisedAt: flag.raisedAt.toISOString(),
  };
}

/**
 * The audit log's record of a step (CLAUDE.md, "Audit log and settings": orders are traced like
 * settings). The reason is the words of the person who took the step; the courier's details are
 * a company's name and a parcel number.
 */
export function statusAudit(change: StatusChange, shipment: Shipment | null): AuditRecord {
  const shipped =
    shipment === null
      ? {}
      : { courierName: shipment.courierName, trackingNumber: shipment.trackingNumber };
  return {
    action: `order.${change.toStatus}`,
    entityType: 'orders.order',
    entityId: change.orderId,
    changedFields: shipment === null ? ['status'] : ['status', 'shipment'],
    before: { status: change.fromStatus },
    after: {
      status: change.toStatus,
      ...(change.reason === null ? {} : { reason: change.reason }),
      ...shipped,
    },
  };
}
