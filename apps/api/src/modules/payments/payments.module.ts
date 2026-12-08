import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../shared/database/index.js';

/**
 * Payments module. Owns the `payments` database schema; no other module may read its tables.
 * Owns: Payment methods (COD, InstaPay now; gateways later), payment proofs and their review, confirmation.
 * Publishes: PaymentConfirmed, PaymentProofRejected.
 */
@Module({
  imports: [DatabaseModule.forModule('payments')],
})
export class PaymentsModule {}
