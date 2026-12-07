import { Module } from '@nestjs/common';

/**
 * Claims module. Owns the `claims` database schema; no other module may read its tables.
 * Owns: Defect and expiry claims, photos, resolution.
 * Publishes: ClaimOpened, ClaimResolved.
 */
@Module({})
export class ClaimsModule {}
