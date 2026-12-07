import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../shared/database/index.js';

/**
 * Sellers module. Owns the `sellers` database schema; no other module may read its tables.
 * Owns: Seller profiles, location, delivery regions and fees, team members, status and its history, tax and VAT registration.
 * Publishes: SellerUpdated, SellerApproved, SellerSuspended, SellerReinstated, SellerClosed.
 */
@Module({
  imports: [DatabaseModule.forModule('sellers')],
})
export class SellersModule {}
