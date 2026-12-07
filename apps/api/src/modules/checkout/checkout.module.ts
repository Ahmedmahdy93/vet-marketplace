import { Module } from '@nestjs/common';

/**
 * Checkout module. Owns the `checkout` database schema; no other module may read its tables.
 * Owns: Carts, and checkout that splits into one order per seller.
 * Publishes: CheckoutCompleted.
 */
@Module({})
export class CheckoutModule {}
