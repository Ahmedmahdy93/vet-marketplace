import { Module } from '@nestjs/common';

/**
 * Quotes module. Owns the `quotes` database schema; no other module may read its tables.
 * Owns: Requests for quote, seller quotes on their own offers, expiry, conversion to order.
 * Publishes: QuoteRequested, QuoteAccepted.
 */
@Module({})
export class QuotesModule {}
