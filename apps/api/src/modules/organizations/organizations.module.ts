import { Module } from '@nestjs/common';

/**
 * Organizations module. Owns the `organizations` database schema; no other module may read its tables.
 * Owns: Buyer organizations (clinics, shops, farms), buyer type, members, addresses, verification documents.
 * Publishes: OrganizationCreated, BuyerVerified.
 */
@Module({})
export class OrganizationsModule {}
