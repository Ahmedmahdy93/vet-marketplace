import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../shared/database/index.js';

/**
 * Organizations module. Owns the `organizations` database schema; no other module may read its tables.
 * Owns: Buyer organizations (clinics, shops, farms), buyer type, members, addresses, verification documents.
 * Publishes: OrganizationCreated, BuyerVerified.
 */
@Module({
  imports: [DatabaseModule.forModule('organizations')],
})
export class OrganizationsModule {}
