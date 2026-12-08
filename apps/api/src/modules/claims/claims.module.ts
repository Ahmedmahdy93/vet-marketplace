import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../shared/database/index.js';

/**
 * Claims module. Owns the `claims` database schema; no other module may read its tables.
 * Owns: Defect and expiry claims, photos, resolution.
 * Publishes: ClaimOpened, ClaimResolved.
 */
@Module({
  imports: [DatabaseModule.forModule('claims')],
})
export class ClaimsModule {}
