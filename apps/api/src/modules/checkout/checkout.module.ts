import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../shared/database/index.js';

/**
 * Checkout module. Owns the `checkout` database schema; no other module may read its tables.
 * Owns: Carts, and checkout that splits into one order per seller.
 * Publishes: CheckoutCompleted.
 */
@Module({
  imports: [DatabaseModule.forModule('checkout')],
})
export class CheckoutModule {}
