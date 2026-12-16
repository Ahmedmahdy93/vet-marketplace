import type { StockLevel } from './offer.js';

/**
 * A reservation's life (architecture doc, "Stock"): checkout holds packs for an order line, the
 * shipment commits them (they leave the shelf), a rejection or cancellation releases them, and a
 * failed delivery returns committed ones to the shelf.
 */
export const RESERVATION_STATUSES = ['held', 'committed', 'released', 'returned'] as const;
export type ReservationStatus = (typeof RESERVATION_STATUSES)[number];

export function isReservationStatus(value: string): value is ReservationStatus {
  return (RESERVATION_STATUSES as readonly string[]).includes(value);
}

export interface StockReservation {
  readonly id: string;
  readonly offerId: string;
  /** Orders' order id. */
  readonly orderId: string;
  /** Orders' order line id; one reservation per line. */
  readonly orderLineId: string;
  readonly quantity: number;
  readonly status: ReservationStatus;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** One order line's claim on an offer's stock, as checkout asks for it. */
export interface ReservationRequest {
  readonly orderLineId: string;
  readonly offerId: string;
  readonly quantity: number;
}

/** A signed change of the two counters of a stock row. */
export interface StockChange {
  readonly onHand: number;
  readonly reserved: number;
}

export const RESERVATION_STEPS = ['commit', 'release', 'return'] as const;
export type ReservationStep = (typeof RESERVATION_STEPS)[number];

/**
 * From which status each step moves a row, to which, and what every pack does to the counters.
 * Committing drops both counters, so on_hand matches the shelf after the shipment; releasing
 * frees the hold; returning puts committed packs back on the shelf.
 */
export const STEP_RULES: Readonly<
  Record<
    ReservationStep,
    {
      readonly from: ReservationStatus;
      readonly to: ReservationStatus;
      readonly perPack: StockChange;
    }
  >
> = {
  commit: { from: 'held', to: 'committed', perPack: { onHand: -1, reserved: -1 } },
  release: { from: 'held', to: 'released', perPack: { onHand: 0, reserved: -1 } },
  return: { from: 'committed', to: 'returned', perPack: { onHand: 1, reserved: 0 } },
};

export function stockChangeOf(step: ReservationStep, quantity: number): StockChange {
  const { perPack } = STEP_RULES[step];
  return { onHand: perPack.onHand * quantity, reserved: perPack.reserved * quantity };
}

/**
 * Stock rows are taken in offer id order, so two checkouts that share offers never wait on each
 * other in a circle (architecture doc, "Stock": "updates its stock rows in offer_id order").
 */
export function inOfferOrder<T extends { readonly offerId: string }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => (a.offerId < b.offerId ? -1 : a.offerId > b.offerId ? 1 : 0));
}

/** The stock row as it was before a hold of `quantity` packs, from the row after it. */
export function beforeHold(after: StockLevel, quantity: number): StockLevel {
  return { ...after, reserved: after.reserved - quantity };
}
