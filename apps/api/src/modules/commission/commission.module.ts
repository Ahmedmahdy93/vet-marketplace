import { Module } from '@nestjs/common';

/**
 * Commission module. Owns the `commission` database schema; no other module may read its tables.
 * Owns: Commission agreements and promo periods (append-only), commission calculation, monthly statements, adjustments, seller payments.
 * Publishes: SettlementIssued, SettlementPaymentRecorded, SettlementOverdue.
 */
@Module({})
export class CommissionModule {}
