import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../shared/database/index.js';

/**
 * Orders module. Owns the `orders` database schema; no other module may read its tables.
 * Owns: Orders, lines (price, tier, VAT, commission and product names frozen at checkout), status history, shipments.
 * Publishes: OrderPlaced, OrderAccepted, OrderRejected, OrderShipped, OrderDelivered, OrderDeliveryFailed, OrderCancelled, OrderClosed.
 */
@Module({
  imports: [DatabaseModule.forModule('orders')],
})
export class OrdersModule {}
