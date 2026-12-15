import { Injectable, Logger } from '@nestjs/common';
import { UnrecoverableError } from 'bullmq';
import { z } from 'zod';
import { type DomainEvent, type EventHandler, Subscribes } from '../../../shared/events/index.js';
import { PaymentCommands } from '../application/payment-commands.js';
import { ORDER_END_REASONS } from '../domain/payment.js';

export const ORDER_PAYMENT_EVENTS = [
  'orders.OrderDelivered',
  'orders.OrderRejected',
  'orders.OrderCancelled',
  'orders.OrderDeliveryFailed',
] as const;

const OrderPayload = z.object({ orderId: z.uuid() });

/**
 * Moves an order's payment as the order moves (architecture doc, "Payments"): a delivery confirms
 * a marketplace seller's cash on delivery, collected at the door; an order that ends (rejected,
 * cancelled, not delivered) fails a payment still pending and makes a confirmed one owed back.
 * The worker runs the handler in one transaction with the consumer's processed_events row, and
 * each move starts from the payment's status, so a redelivery changes nothing.
 */
@Injectable()
@Subscribes({ consumer: 'payments', events: [...ORDER_PAYMENT_EVENTS] })
export class OnOrderStep implements EventHandler {
  private readonly logger = new Logger(OnOrderStep.name);

  constructor(private readonly commands: PaymentCommands) {}

  async handle(event: DomainEvent): Promise<void> {
    const parsed = OrderPayload.safeParse(event.payload);
    if (!parsed.success) {
      throw new UnrecoverableError(`${event.type} ${event.id} carries no order id`);
    }
    const { orderId } = parsed.data;
    const reason = ORDER_END_REASONS[event.type];
    const payment =
      event.type === 'orders.OrderDelivered'
        ? await this.commands.orderDelivered(orderId)
        : reason === undefined
          ? unknownEvent(event.type)
          : await this.commands.orderEnded(orderId, reason);
    this.logger.log({
      msg: payment === undefined ? 'left an order payment as it was' : 'moved an order payment',
      eventId: event.id,
      eventType: event.type,
      orderId,
      paymentId: payment?.id,
      status: payment?.status,
    });
  }
}

function unknownEvent(type: string): never {
  throw new UnrecoverableError(`${type} does not move a payment`);
}
