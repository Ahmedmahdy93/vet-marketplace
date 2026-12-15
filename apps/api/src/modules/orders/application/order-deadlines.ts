import { DomainError } from '@vet/contracts';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import {
  deliveredBy,
  OVERDUE_KINDS,
  type OverdueKind,
  overduePayload,
} from '../domain/lifecycle.js';
import type { OrderCommands } from './order-commands.js';
import type {
  EventPublisher,
  OrdersRepository,
  OverdueCandidate,
  SettingsSource,
} from './ports.js';

/** Orders one run handles at most per kind; the next run takes the rest. */
export const DEADLINE_BATCH = 200;

/**
 * The two jobs that watch the clock (architecture doc, "Order lifecycle"). `flagOverdue` raises a
 * flag for every order that passed a deadline (waiting for the seller longer than
 * `orderAcceptHours`, or accepted and past its ship-by time) and publishes
 * `orders.OrderOverdue` once per flag, the reminder the seller's team gets. `closeDue` closes the
 * delivered orders whose claim window ended, each in its own transaction as the system; an order
 * someone moved meanwhile is left for the next run.
 */
export class OrderDeadlines {
  constructor(
    private readonly orders: OrdersRepository,
    private readonly settings: SettingsSource,
    private readonly commands: OrderCommands,
    private readonly uow: UnitOfWork,
    private readonly events: EventPublisher,
  ) {}

  async flagOverdue(now: Date = new Date()): Promise<Record<OverdueKind, number>> {
    const { orderAcceptHours } = await this.settings.current();
    return this.uow.run(async () => {
      const late: Record<OverdueKind, readonly OverdueCandidate[]> = {
        not_accepted: await this.orders.lateToAccept(now, orderAcceptHours, DEADLINE_BATCH),
        not_shipped: await this.orders.lateToShip(now, DEADLINE_BATCH),
      };
      const raised: Record<OverdueKind, number> = { not_accepted: 0, not_shipped: 0 };
      for (const kind of OVERDUE_KINDS) {
        for (const { order, dueAt } of late[kind]) {
          const flag = await this.orders.insertOverdueFlag({
            orderId: order.id,
            kind,
            dueAt,
            raisedAt: now,
          });
          if (flag === undefined) continue;
          await this.events.publish({
            type: 'orders.OrderOverdue',
            aggregateType: 'overdue_flag',
            aggregateId: flag.id,
            sequenceNumber: 1,
            payload: overduePayload(order, flag),
          });
          raised[kind] += 1;
        }
      }
      return raised;
    });
  }

  async closeDue(now: Date = new Date()): Promise<number> {
    const { claimWindowDays } = await this.settings.current();
    const due = await this.orders.deliveredBefore(
      deliveredBy(now, claimWindowDays),
      DEADLINE_BATCH,
    );
    let closed = 0;
    for (const { orderId, version } of due) {
      try {
        await this.commands.change({ orderId, version, to: 'closed' }, { kind: 'system' });
        closed += 1;
      } catch (error) {
        if (
          error instanceof DomainError &&
          (error.code === 'common.version_conflict' ||
            error.code === 'orders.invalid_status_transition')
        ) {
          continue;
        }
        throw error;
      }
    }
    return closed;
  }
}
