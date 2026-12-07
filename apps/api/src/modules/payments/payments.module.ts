import { Module } from '@nestjs/common';

/**
 * Payments module. Owns the `payments` database schema; no other module may read its tables.
 * Owns: Payment methods (COD, InstaPay now; gateways later), payment proofs and their review, confirmation.
 * Publishes: PaymentConfirmed, PaymentProofRejected.
 */
@Module({})
export class PaymentsModule {}
