import { Injectable, Logger } from '@nestjs/common';
import { UnrecoverableError } from 'bullmq';
import { z } from 'zod';
import { type DomainEvent, type EventHandler, Subscribes } from '../../../shared/events/index.js';
import { StockReservations } from '../application/stock-reservations.js';

export const ORDER_STOCK_EVENTS = [
  'orders.OrderShipped',
  'orders.OrderRejected',
  'orders.OrderCancelled',
  'orders.OrderDeliveryFailed',
] as const;

const OrderPayload = z.object({ orderId: z.uuid() });

/**
 * Moves an order's held stock as the order moves (architecture doc, "Stock"): shipping commits
 * the held packs (they leave the shelf), a rejection or a cancellation releases them, and a
 * failed delivery puts the committed packs back. A failed delivery commits first, so the packs
 * come back even when its event arrives before the shipping's, whose commit then finds nothing
 * held. Each step moves reservations only from their expected status, and the worker runs the
 * handler in one transaction with the consumer's processed_events row, so a redelivery changes
 * nothing.
 */
@Injectable()
@Subscribes({ consumer: 'offers', events: [...ORDER_STOCK_EVENTS] })
export class OnOrderChanged implements EventHandler {
  private readonly logger = new Logger(OnOrderChanged.name);

  constructor(private readonly reservations: StockReservations) {}

  async handle(event: DomainEvent): Promise<void> {
    const parsed = OrderPayload.safeParse(event.payload);
    if (!parsed.success) {
      throw new UnrecoverableError(`${event.type} ${event.id} carries no order id`);
    }
    const { orderId } = parsed.data;
    const moved = await this.move(event.type, orderId);
    this.logger.log({
      msg: 'moved the stock of an order',
      eventId: event.id,
      eventType: event.type,
      orderId,
      reservations: moved,
    });
  }

  private async move(type: string, orderId: string): Promise<number> {
    switch (type) {
      case 'orders.OrderShipped':
        return (await this.reservations.commit(orderId)).length;
      case 'orders.OrderRejected':
      case 'orders.OrderCancelled':
        return (await this.reservations.release(orderId)).length;
      case 'orders.OrderDeliveryFailed': {
        const committed = await this.reservations.commit(orderId);
        const returned = await this.reservations.markReturned(orderId);
        return committed.length + returned.length;
      }
      default:
        throw new UnrecoverableError(`${type} does not move stock`);
    }
  }
}
