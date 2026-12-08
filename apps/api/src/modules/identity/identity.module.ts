import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../shared/database/index.js';

/**
 * Identity module. Owns the `identity` database schema; no other module may read its tables.
 * Owns: Users, credentials, social logins, sessions, OTP, staff roles, language preference, consent records.
 * Publishes: UserRegistered, UserErased.
 */
@Module({
  imports: [DatabaseModule.forModule('identity')],
})
export class IdentityModule {}
