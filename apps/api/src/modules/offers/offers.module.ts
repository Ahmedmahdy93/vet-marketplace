import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../shared/database/index.js';

/**
 * Offers module. Owns the `offers` database schema; no other module may read its tables.
 * Owns: Seller offers on products: price, tiers, MOQ, expiry; stock levels, reservations and own-stock receipts; read copies of seller status and delivery regions.
 * Publishes: OfferChanged, StockLow.
 */
@Module({
  imports: [DatabaseModule.forModule('offers')],
})
export class OffersModule {}
