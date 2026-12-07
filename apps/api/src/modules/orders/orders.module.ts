import { Module } from '@nestjs/common';

/**
 * Orders module. Owns the `orders` database schema; no other module may read its tables.
 * Owns: Orders, lines (price, tier, VAT, commission and product names frozen at checkout), status history, shipments.
 * Publishes: OrderPlaced, OrderAccepted, OrderRejected, OrderShipped, OrderDelivered, OrderDeliveryFailed, OrderCancelled, OrderClosed.
 */
@Module({})
export class OrdersModule {}
