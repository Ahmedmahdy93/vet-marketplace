import { isLanguage } from '@vet/i18n';
import { type Selectable, sql } from 'kysely';
import { isStaffRole, type StaffRole } from '../../../shared/auth/principal.js';
import type { ModuleDatabase } from '../../../shared/database/module-database.js';
import { isPlatform } from '../../../shared/context/work-context.js';
import { type ConsentRecord, type ConsentSubject, isConsentPurpose } from '../domain/consent.js';
import type { SocialProvider } from '../domain/external-login.js';
import type { Identifier } from '../domain/identifier.js';
import type { Lockout } from '../domain/lockout.js';
import type { OtpCode, OtpPurpose } from '../domain/otp.js';
import {
  isStaffSetStatus,
  type SessionRevokedReason,
  type User,
  type UserStatus,
  type UserStatusChange,
} from '../domain/user.js';
import type {
  ConsentsRepository,
  ExternalLoginsRepository,
  LockoutsRepository,
  NewConsentRecord,
  NewOtpCode,
  NewSession,
  NewUser,
  NewUserStatusChange,
  OtpCodesRepository,
  ProfileChanges,
  RefreshTokenRecord,
  SessionsRepository,
  StoredRefreshToken,
  UsersRepository,
  UserStatusChangesRepository,
} from '../application/ports.js';
import type { DB, Users, UserStatusChanges } from './database.types.js';

function toUser(row: Selectable<Users>): User {
  return {
    id: row.id,
    email: row.email,
    phone: row.phone,
    name: row.name,
    preferredLanguage: isLanguage(row.preferredLanguage) ? row.preferredLanguage : 'ar',
    status: row.status as UserStatus,
    version: Number(row.version),
  };
}

export class KyselyUsersRepository implements UsersRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async findByIdentifier(
    identifier: Identifier,
  ): Promise<(User & { passwordHash: string | null }) | undefined> {
    const row = await this.db.query
      .selectFrom('users')
      .selectAll()
      .where(identifier.kind === 'email' ? 'email' : 'phone', '=', identifier.value)
      .where('status', '!=', 'erased')
      .executeTakeFirst();
    return row === undefined ? undefined : { ...toUser(row), passwordHash: row.passwordHash };
  }

  async findByIds(ids: readonly string[]): Promise<readonly User[]> {
    if (ids.length === 0) return [];
    const rows = await this.db.query
      .selectFrom('users')
      .selectAll()
      .where('id', 'in', [...ids])
      .where('status', '!=', 'erased')
      .execute();
    return rows.map(toUser);
  }

  async findById(id: string): Promise<User | undefined> {
    const row = await this.db.query
      .selectFrom('users')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst();
    return row === undefined ? undefined : toUser(row);
  }

  async findPasswordHash(id: string): Promise<string | null | undefined> {
    const row = await this.db.query
      .selectFrom('users')
      .select('passwordHash')
      .where('id', '=', id)
      .where('status', '!=', 'erased')
      .executeTakeFirst();
    return row?.passwordHash;
  }

  async insert(user: NewUser): Promise<User> {
    const row = await this.db.query
      .insertInto('users')
      .values({
        email: user.identifier.kind === 'email' ? user.identifier.value : null,
        phone: user.identifier.kind === 'phone' ? user.identifier.value : null,
        name: user.name,
        passwordHash: user.passwordHash,
        preferredLanguage: user.preferredLanguage,
        emailVerifiedAt: user.emailVerifiedAt,
        phoneVerifiedAt: user.phoneVerifiedAt,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
    return toUser(row);
  }

  async update(id: string, changes: ProfileChanges): Promise<User> {
    const row = await this.db.query
      .updateTable('users')
      .set({
        ...(changes.name === undefined ? {} : { name: changes.name }),
        ...(changes.preferredLanguage === undefined
          ? {}
          : { preferredLanguage: changes.preferredLanguage }),
        version: sql`version + 1`,
        updatedAt: new Date(),
      })
      .where('id', '=', id)
      .returningAll()
      .executeTakeFirstOrThrow();
    return toUser(row);
  }

  async setPasswordHash(id: string, passwordHash: string): Promise<void> {
    await this.db.query
      .updateTable('users')
      .set({ passwordHash, version: sql`version + 1`, updatedAt: new Date() })
      .where('id', '=', id)
      .execute();
  }

  async erase(id: string, now: Date): Promise<User> {
    await this.db.query.deleteFrom('staffRoles').where('userId', '=', id).execute();
    const row = await this.db.query
      .updateTable('users')
      .set({
        email: null,
        phone: null,
        name: null,
        passwordHash: null,
        emailVerifiedAt: null,
        phoneVerifiedAt: null,
        status: 'erased',
        version: sql`version + 1`,
        updatedAt: now,
      })
      .where('id', '=', id)
      .returningAll()
      .executeTakeFirstOrThrow();
    return toUser(row);
  }

  async markEmailVerified(id: string, now: Date): Promise<void> {
    await this.db.query
      .updateTable('users')
      .set({ emailVerifiedAt: now, updatedAt: now })
      .where('id', '=', id)
      .where('emailVerifiedAt', 'is', null)
      .execute();
  }

  async markPhoneVerified(id: string, now: Date): Promise<void> {
    await this.db.query
      .updateTable('users')
      .set({ phoneVerifiedAt: now, updatedAt: now })
      .where('id', '=', id)
      .where('phoneVerifiedAt', 'is', null)
      .execute();
  }

  async staffRoleOf(userId: string): Promise<StaffRole | undefined> {
    const row = await this.db.query
      .selectFrom('staffRoles')
      .select('role')
      .where('userId', '=', userId)
      .executeTakeFirst();
    return row !== undefined && isStaffRole(row.role) ? row.role : undefined;
  }

  async setStatus(
    id: string,
    from: UserStatus,
    to: UserStatus,
    expectedVersion: number,
    now: Date,
  ): Promise<User | undefined> {
    const row = await this.db.query
      .updateTable('users')
      .set({ status: to, version: sql`version + 1`, updatedAt: now })
      .where('id', '=', id)
      .where('status', '=', from)
      .where('version', '=', String(expectedVersion))
      .returningAll()
      .executeTakeFirst();
    return row === undefined ? undefined : toUser(row);
  }
}

function toStatusChange(row: Selectable<UserStatusChanges>): UserStatusChange {
  return {
    id: row.id,
    userId: row.userId,
    fromStatus: isStaffSetStatus(row.fromStatus) ? row.fromStatus : 'active',
    toStatus: isStaffSetStatus(row.toStatus) ? row.toStatus : 'active',
    reason: row.reason,
    changedBy: row.changedBy,
    createdAt: row.createdAt,
  };
}

export class KyselyUserStatusChangesRepository implements UserStatusChangesRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async insert(change: NewUserStatusChange): Promise<UserStatusChange> {
    const row = await this.db.query
      .insertInto('userStatusChanges')
      .values(change)
      .returningAll()
      .executeTakeFirstOrThrow();
    return toStatusChange(row);
  }

  async list(userId: string): Promise<readonly UserStatusChange[]> {
    const rows = await this.db.query
      .selectFrom('userStatusChanges')
      .selectAll()
      .where('userId', '=', userId)
      .orderBy('createdAt')
      .orderBy('id')
      .execute();
    return rows.map(toStatusChange);
  }
}

export class KyselySessionsRepository implements SessionsRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async create(session: NewSession, token: StoredRefreshToken): Promise<void> {
    await this.db.query
      .insertInto('sessions')
      .values({
        id: session.id,
        userId: session.userId,
        platform: session.platform,
        appVersion: session.appVersion,
        expiresAt: session.expiresAt,
      })
      .execute();
    await this.db.query
      .insertInto('refreshTokens')
      .values({ tokenHash: token.hash, sessionId: session.id, expiresAt: token.expiresAt })
      .execute();
  }

  async findRefreshToken(tokenHash: string): Promise<RefreshTokenRecord | undefined> {
    const row = await this.db.query
      .selectFrom('refreshTokens')
      .innerJoin('sessions', 'sessions.id', 'refreshTokens.sessionId')
      .select([
        'refreshTokens.sessionId',
        'sessions.userId',
        'refreshTokens.expiresAt',
        'refreshTokens.usedAt',
        'sessions.expiresAt as sessionExpiresAt',
        'sessions.revokedAt as sessionRevokedAt',
      ])
      .where('refreshTokens.tokenHash', '=', tokenHash)
      .executeTakeFirst();
    return row === undefined
      ? undefined
      : {
          sessionId: row.sessionId,
          userId: row.userId,
          expiresAt: row.expiresAt,
          usedAt: row.usedAt,
          sessionExpiresAt: row.sessionExpiresAt,
          sessionRevokedAt: row.sessionRevokedAt,
        };
  }

  async claimRefreshToken(tokenHash: string, now: Date): Promise<boolean> {
    const claimed = await this.db.query
      .updateTable('refreshTokens')
      .set({ usedAt: now })
      .where('tokenHash', '=', tokenHash)
      .where('usedAt', 'is', null)
      .returning('tokenHash')
      .executeTakeFirst();
    return claimed !== undefined;
  }

  async addRefreshToken(sessionId: string, token: StoredRefreshToken, now: Date): Promise<void> {
    await this.db.query
      .insertInto('refreshTokens')
      .values({ tokenHash: token.hash, sessionId, expiresAt: token.expiresAt })
      .execute();
    await this.db.query
      .updateTable('sessions')
      .set({ lastSeenAt: now })
      .where('id', '=', sessionId)
      .execute();
  }

  async revokeSession(sessionId: string, reason: SessionRevokedReason, now: Date): Promise<void> {
    await this.db.query
      .updateTable('sessions')
      .set({ revokedAt: now, revokedReason: reason })
      .where('id', '=', sessionId)
      .where('revokedAt', 'is', null)
      .execute();
  }

  async revokeUserSessions(
    userId: string,
    reason: SessionRevokedReason,
    now: Date,
    exceptSessionId?: string,
  ): Promise<void> {
    let query = this.db.query
      .updateTable('sessions')
      .set({ revokedAt: now, revokedReason: reason })
      .where('userId', '=', userId)
      .where('revokedAt', 'is', null);
    if (exceptSessionId !== undefined) query = query.where('id', '!=', exceptSessionId);
    await query.execute();
  }

  async deleteUserSessions(userId: string): Promise<void> {
    // The refresh tokens go with their sessions (ON DELETE CASCADE).
    await this.db.query.deleteFrom('sessions').where('userId', '=', userId).execute();
  }

  async lastSeenAt(userId: string): Promise<Date | null> {
    const row = await this.db.query
      .selectFrom('sessions')
      .select((eb) => eb.fn.max('lastSeenAt').as('lastSeenAt'))
      .where('userId', '=', userId)
      .executeTakeFirst();
    return row?.lastSeenAt ?? null;
  }
}

export class KyselyLockoutsRepository implements LockoutsRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async find(identifierHash: string): Promise<Lockout | undefined> {
    const row = await this.db.query
      .selectFrom('signInLockouts')
      .selectAll()
      .where('identifierHash', '=', identifierHash)
      .executeTakeFirst();
    return row === undefined
      ? undefined
      : {
          failedAttempts: row.failedAttempts,
          firstFailedAt: row.firstFailedAt,
          lastFailedAt: row.lastFailedAt,
          lockedUntil: row.lockedUntil,
        };
  }

  async save(identifierHash: string, lockout: Lockout): Promise<void> {
    await this.db.query
      .insertInto('signInLockouts')
      .values({
        identifierHash,
        failedAttempts: lockout.failedAttempts,
        firstFailedAt: lockout.firstFailedAt,
        lastFailedAt: lockout.lastFailedAt,
        lockedUntil: lockout.lockedUntil,
      })
      .onConflict((conflict) =>
        conflict.column('identifierHash').doUpdateSet({
          failedAttempts: lockout.failedAttempts,
          firstFailedAt: lockout.firstFailedAt,
          lastFailedAt: lockout.lastFailedAt,
          lockedUntil: lockout.lockedUntil,
        }),
      )
      .execute();
  }

  async clear(identifierHash: string): Promise<void> {
    await this.db.query
      .deleteFrom('signInLockouts')
      .where('identifierHash', '=', identifierHash)
      .execute();
  }

  async deleteStaleBefore(cutoff: Date): Promise<number> {
    const result = await this.db.query
      .deleteFrom('signInLockouts')
      .where('lastFailedAt', '<', cutoff)
      .executeTakeFirst();
    return Number(result.numDeletedRows);
  }
}

export class KyselyOtpCodesRepository implements OtpCodesRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async sentAtSince(
    identifierHash: string,
    purpose: OtpPurpose,
    since: Date,
  ): Promise<readonly Date[]> {
    const rows = await this.db.query
      .selectFrom('otpCodes')
      .select('createdAt')
      .where('identifierHash', '=', identifierHash)
      .where('purpose', '=', purpose)
      .where('createdAt', '>=', since)
      .execute();
    return rows.map((row) => row.createdAt);
  }

  async insert(code: NewOtpCode): Promise<void> {
    await this.db.query
      .insertInto('otpCodes')
      .values({
        id: code.id,
        identifierHash: code.identifierHash,
        purpose: code.purpose,
        codeHash: code.codeHash,
        createdAt: code.createdAt,
        expiresAt: code.expiresAt,
      })
      .execute();
  }

  async findLatest(identifierHash: string, purpose: OtpPurpose): Promise<OtpCode | undefined> {
    const row = await this.db.query
      .selectFrom('otpCodes')
      .selectAll()
      .where('identifierHash', '=', identifierHash)
      .where('purpose', '=', purpose)
      .orderBy('createdAt', 'desc')
      .limit(1)
      .executeTakeFirst();
    return row === undefined
      ? undefined
      : {
          id: row.id,
          codeHash: row.codeHash,
          createdAt: row.createdAt,
          expiresAt: row.expiresAt,
          wrongAttempts: row.wrongAttempts,
          usedAt: row.usedAt,
        };
  }

  async recordWrongAttempt(id: string): Promise<void> {
    await this.db.query
      .updateTable('otpCodes')
      .set({ wrongAttempts: sql`wrong_attempts + 1` })
      .where('id', '=', id)
      .execute();
  }

  async markUsed(id: string, now: Date): Promise<void> {
    await this.db.query.updateTable('otpCodes').set({ usedAt: now }).where('id', '=', id).execute();
  }

  async delete(id: string): Promise<void> {
    await this.db.query.deleteFrom('otpCodes').where('id', '=', id).execute();
  }

  async deleteExpiredBefore(cutoff: Date): Promise<number> {
    const result = await this.db.query
      .deleteFrom('otpCodes')
      .where('expiresAt', '<', cutoff)
      .executeTakeFirst();
    return Number(result.numDeletedRows);
  }
}

export class KyselyExternalLoginsRepository implements ExternalLoginsRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async findUserId(provider: SocialProvider, subject: string): Promise<string | undefined> {
    const row = await this.db.query
      .selectFrom('externalLogins')
      .select('userId')
      .where('provider', '=', provider)
      .where('subject', '=', subject)
      .executeTakeFirst();
    return row?.userId;
  }

  async link(provider: SocialProvider, subject: string, userId: string, now: Date): Promise<void> {
    await this.db.query
      .insertInto('externalLogins')
      .values({ provider, subject, userId, createdAt: now, lastSignedInAt: now })
      .execute();
  }

  async touch(provider: SocialProvider, subject: string, now: Date): Promise<void> {
    await this.db.query
      .updateTable('externalLogins')
      .set({ lastSignedInAt: now })
      .where('provider', '=', provider)
      .where('subject', '=', subject)
      .execute();
  }

  async deleteForUser(userId: string): Promise<void> {
    await this.db.query.deleteFrom('externalLogins').where('userId', '=', userId).execute();
  }
}

export class KyselyConsentsRepository implements ConsentsRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async insert(record: NewConsentRecord): Promise<void> {
    await this.db.query
      .insertInto('consentRecords')
      .values({
        subjectKind: record.subject.kind,
        subjectId: record.subject.id,
        purpose: record.purpose,
        granted: record.granted,
        policyVersion: record.policyVersion,
        platform: record.platform,
        recordedAt: record.recordedAt,
      })
      .execute();
  }

  async current(subject: ConsentSubject): Promise<readonly ConsentRecord[]> {
    const rows = await this.db.query
      .selectFrom('consentRecords')
      .selectAll()
      .distinctOn('purpose')
      .where('subjectKind', '=', subject.kind)
      .where('subjectId', '=', subject.id)
      .orderBy('purpose')
      .orderBy('recordedAt', 'desc')
      .execute();
    const records: ConsentRecord[] = [];
    for (const row of rows) {
      if (!isConsentPurpose(row.purpose)) continue;
      records.push({
        purpose: row.purpose,
        granted: row.granted,
        policyVersion: row.policyVersion,
        platform: isPlatform(row.platform) ? row.platform : 'web',
        recordedAt: row.recordedAt,
      });
    }
    return records;
  }

  async deleteSubjectsInactiveBefore(cutoff: Date): Promise<number> {
    const result = await this.db.query
      .deleteFrom('consentRecords')
      .where(
        sql`(subject_kind, subject_id)`,
        'in',
        this.db.query
          .selectFrom('consentRecords')
          .select(['subjectKind', 'subjectId'])
          .groupBy(['subjectKind', 'subjectId'])
          .having(sql`max(recorded_at)`, '<', cutoff),
      )
      .executeTakeFirst();
    return Number(result.numDeletedRows);
  }
}
