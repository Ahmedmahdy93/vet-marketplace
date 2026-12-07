import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../shared/database/index.js';

/**
 * Quotes module. Owns the `quotes` database schema; no other module may read its tables.
 * Owns: Requests for quote, seller quotes on their own offers, expiry, conversion to order.
 * Publishes: QuoteRequested, QuoteAccepted.
 */
@Module({
  imports: [DatabaseModule.forModule('quotes')],
})
export class QuotesModule {}
