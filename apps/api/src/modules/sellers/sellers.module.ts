import { Module } from '@nestjs/common';

/**
 * Sellers module. Owns the `sellers` database schema; no other module may read its tables.
 * Owns: Seller profiles, location, delivery regions and fees, team members, status and its history, tax and VAT registration.
 * Publishes: SellerUpdated, SellerApproved, SellerSuspended, SellerReinstated, SellerClosed.
 */
@Module({})
export class SellersModule {}
