import { Module } from '@nestjs/common';

/**
 * Offers module. Owns the `offers` database schema; no other module may read its tables.
 * Owns: Seller offers on products: price, tiers, MOQ, expiry; stock levels, reservations and own-stock receipts; read copies of seller status and delivery regions.
 * Publishes: OfferChanged, StockLow.
 */
@Module({})
export class OffersModule {}
