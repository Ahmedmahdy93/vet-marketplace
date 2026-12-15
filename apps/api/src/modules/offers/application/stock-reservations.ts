import { DomainError, type DomainErrorItem } from '@vet/contracts';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { availableQuantity, isLowStock, type StockLevel } from '../domain/offer.js';
import {
  beforeHold,
  inOfferOrder,
  type ReservationRequest,
  type ReservationStep,
  STEP_RULES,
  type StockReservation,
  stockChangeOf,
} from '../domain/reservation.js';
import type { OfferEvents } from './offer-events.js';
import type { OffersRepository, StockRepository, StockReservationsRepository } from './ports.js';

export interface ReserveStockInput {
  /** Orders' order id; every step later names it. */
  readonly orderId: string;
  readonly items: readonly ReservationRequest[];
}

/**
 * Stock reservations, a public interface of the module (architecture doc, "Stock"). Checkout
 * calls `reserve` inside its own transaction (the unit of work joins it): each stock row is raised
 * in offer id order only while enough packs are available, and a held row is written per order
 * line; one line short means 409 `offers.insufficient_stock` naming every short line, and the
 * transaction rolls back. The order's later events move the held rows: `commit` when it ships,
 * `release` when it is rejected or cancelled, `markReturned` when the delivery fails. Each step
 * moves rows only from their expected status and changes the counters only for the rows it
 * moved, so a repeated event changes nothing. Every count change publishes `OfferChanged`, and a
 * hold that takes the available quantity to the threshold publishes `StockLow`.
 */
export class StockReservations {
  constructor(
    private readonly offers: OffersRepository,
    private readonly stock: StockRepository,
    private readonly reservations: StockReservationsRepository,
    private readonly uow: UnitOfWork,
    private readonly events: OfferEvents,
  ) {}

  async reserve(
    input: ReserveStockInput,
    now: Date = new Date(),
  ): Promise<readonly StockReservation[]> {
    for (const item of input.items) {
      if (!Number.isInteger(item.quantity) || item.quantity < 1) {
        throw new Error(
          `A reservation needs a whole quantity of 1 or more, not ${String(item.quantity)}`,
        );
      }
    }
    return this.uow.run(async () => {
      const ordered = inOfferOrder(input.items.map((item, index) => ({ ...item, index })));
      const shortages: DomainErrorItem[] = [];
      const held: { readonly item: ReservationRequest; readonly after: StockLevel }[] = [];
      for (const item of ordered) {
        const after = await this.stock.reserve(item.offerId, item.quantity, now);
        if (after === undefined) {
          const current = await this.stock.find(item.offerId);
          shortages.push({
            pointer: `/items/${String(item.index)}`,
            code: 'offers.only_available',
            params: { available: current === undefined ? 0 : availableQuantity(current) },
          });
          continue;
        }
        held.push({ item, after });
      }
      if (shortages.length > 0) {
        throw new DomainError('offers.insufficient_stock', { count: shortages.length }, shortages);
      }
      const rows: StockReservation[] = [];
      for (const { item, after } of held) {
        rows.push(
          await this.reservations.insert({
            orderId: input.orderId,
            orderLineId: item.orderLineId,
            offerId: item.offerId,
            quantity: item.quantity,
          }),
        );
        await this.publishStock(item.offerId, after, beforeHold(after, item.quantity));
      }
      return rows;
    });
  }

  /** The order shipped: its held packs leave the shelf. */
  commit(orderId: string, now: Date = new Date()): Promise<readonly StockReservation[]> {
    return this.step(orderId, 'commit', now);
  }

  /** The order was rejected or cancelled: its held packs are free again. */
  release(orderId: string, now: Date = new Date()): Promise<readonly StockReservation[]> {
    return this.step(orderId, 'release', now);
  }

  /** The delivery failed: the committed packs are back on the shelf. */
  markReturned(orderId: string, now: Date = new Date()): Promise<readonly StockReservation[]> {
    return this.step(orderId, 'return', now);
  }

  /** The order's reservations, in offer order. */
  listForOrder(orderId: string): Promise<readonly StockReservation[]> {
    return this.reservations.listForOrder(orderId);
  }

  private step(
    orderId: string,
    step: ReservationStep,
    now: Date,
  ): Promise<readonly StockReservation[]> {
    return this.uow.run(async () => {
      const rule = STEP_RULES[step];
      const moved = await this.reservations.move(orderId, rule.from, rule.to, now);
      for (const row of moved) {
        const after = await this.stock.adjust(row.offerId, stockChangeOf(step, row.quantity), now);
        await this.publishStock(row.offerId, after, undefined);
      }
      return moved;
    });
  }

  /** `OfferChanged` with the new counts, and `StockLow` when a hold just took the available quantity to the threshold. */
  private async publishStock(
    offerId: string,
    after: StockLevel,
    before: StockLevel | undefined,
  ): Promise<void> {
    const offer = await this.offers.find(offerId);
    if (offer === undefined) throw new Error(`Stock row of offer ${offerId} has no offer`);
    await this.events.changed(offer, { stock: after });
    if (before !== undefined && isLowStock(after) && !isLowStock(before)) {
      await this.events.stockLow(offer, after);
    }
  }
}
