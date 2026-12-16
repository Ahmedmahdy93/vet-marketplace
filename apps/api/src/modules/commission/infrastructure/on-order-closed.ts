import { Injectable, Logger } from '@nestjs/common';
import { isDecimalString, Money, Percent, PERCENT_PATTERN } from '@vet/money';
import { UnrecoverableError } from 'bullmq';
import { z } from 'zod';
import { type DomainEvent, type EventHandler, Subscribes } from '../../../shared/events/index.js';
import type { NewStatementLine } from '../application/ports.js';
import { StatementRun } from '../application/statement-run.js';
import { COMMISSION_SOURCE_KINDS } from '../domain/period.js';

const amount = z.string().refine(isDecimalString);
const percent = z.string().regex(PERCENT_PATTERN);
const moment = z.iso.datetime({ offset: true });

/** What this module reads of `orders.OrderClosed`: the store, the times and the lines as the order froze them. */
const ClosedOrder = z.object({
  orderId: z.uuid(),
  number: z.string().regex(/^\d+-\d+$/),
  sellerId: z.uuid(),
  sellerIsPlatform: z.boolean(),
  changedAt: moment,
  deliveredAt: moment,
  lines: z.array(
    z.object({
      lineId: z.uuid(),
      productId: z.uuid(),
      quantity: z.int().min(1),
      unitPrice: amount,
      lineTotal: amount,
      commissionPercent: percent,
      commissionAmount: amount,
      commissionSource: z.object({
        kind: z.enum(COMMISSION_SOURCE_KINDS),
        id: z.uuid().nullable(),
      }),
    }),
  ),
});

/**
 * Records a closed order's lines for the monthly statements (architecture doc, "Monthly
 * settlement": the statement bills the lines closed in the month, each with the commission the
 * order stored). The platform's own store is left out: the platform collects its sales itself.
 * The worker runs the handler in one transaction with the consumer's processed_events row, and a
 * line recorded before stays as it is, so a redelivery changes nothing.
 */
@Injectable()
@Subscribes({ consumer: 'commission', events: ['orders.OrderClosed'] })
export class OnOrderClosed implements EventHandler {
  private readonly logger = new Logger(OnOrderClosed.name);

  constructor(private readonly run: StatementRun) {}

  async handle(event: DomainEvent): Promise<void> {
    const parsed = ClosedOrder.safeParse(event.payload);
    if (!parsed.success || parsed.data.orderId !== event.aggregateId) {
      throw new UnrecoverableError(`${event.type} ${event.id} does not carry a closed order`);
    }
    const order = parsed.data;
    if (order.sellerIsPlatform) {
      this.logger.log({
        msg: 'own stock: no statement lines',
        eventId: event.id,
        orderId: order.orderId,
      });
      return;
    }
    const closedAt = new Date(order.changedAt);
    const deliveredAt = new Date(order.deliveredAt);
    const lines: NewStatementLine[] = order.lines.map((line) => ({
      orderLineId: line.lineId,
      orderId: order.orderId,
      orderNumber: order.number,
      sellerId: order.sellerId,
      productId: line.productId,
      quantity: line.quantity,
      unitPrice: Money.of(line.unitPrice),
      lineTotal: Money.of(line.lineTotal),
      commissionPercent: Percent.of(line.commissionPercent),
      commissionAmount: Money.of(line.commissionAmount),
      commissionSource: line.commissionSource,
      deliveredAt,
      closedAt,
    }));
    const recorded = await this.run.recordClosedOrder(lines);
    this.logger.log({
      msg: 'recorded the lines of a closed order for the statements',
      eventId: event.id,
      orderId: order.orderId,
      sellerId: order.sellerId,
      lines: lines.length,
      recorded,
    });
  }
}
