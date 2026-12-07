import type { Language } from '@vet/i18n';
import type { Principal, StaffRole } from '../../../shared/auth/principal.js';
import type { Platform } from '../../../shared/context/work-context.js';
import type { Identifier } from '../domain/identifier.js';
import type { Lockout } from '../domain/lockout.js';
import type { SessionRevokedReason, User } from '../domain/user.js';

/** Argon2id behind a port, so use cases stay testable without hashing. */
export interface PasswordHasher {
  hash(password: string): Promise<string>;
  verify(hash: string, password: string): Promise<boolean>;
  /** Spends the time of a real check, for identifiers that have no account. */
  verifyNothing(): Promise<void>;
}
export const PASSWORD_HASHER = Symbol('PasswordHasher');

export interface NewUser {
  readonly identifier: Identifier;
  readonly passwordHash: string;
  readonly name: string | null;
  readonly preferredLanguage: Language;
}

export interface ProfileChanges {
  readonly name?: string | null | undefined;
  readonly preferredLanguage?: Language | undefined;
}

export interface UsersRepository {
  /** Live users only: an erased user has no email or phone left anyway. */
  findByIdentifier(
    identifier: Identifier,
  ): Promise<(User & { passwordHash: string | null }) | undefined>;
  findById(id: string): Promise<User | undefined>;
  findPasswordHash(id: string): Promise<string | null | undefined>;
  insert(user: NewUser): Promise<User>;
  /** Applies the changes and bumps `version`. */
  update(id: string, changes: ProfileChanges): Promise<User>;
  setPasswordHash(id: string, passwordHash: string): Promise<void>;
  staffRoleOf(userId: string): Promise<StaffRole | undefined>;
}
export const USERS_REPOSITORY = Symbol('UsersRepository');

export interface NewSession {
  readonly id: string;
  readonly userId: string;
  readonly platform: Platform;
  readonly appVersion: string | null;
  readonly expiresAt: Date;
}

export interface StoredRefreshToken {
  readonly hash: string;
  readonly expiresAt: Date;
}

export interface RefreshTokenRecord {
  readonly sessionId: string;
  readonly userId: string;
  readonly expiresAt: Date;
  readonly usedAt: Date | null;
  readonly sessionExpiresAt: Date;
  readonly sessionRevokedAt: Date | null;
}

export interface SessionsRepository {
  create(session: NewSession, token: StoredRefreshToken): Promise<void>;
  findRefreshToken(tokenHash: string): Promise<RefreshTokenRecord | undefined>;
  /** Marks the token used; false when another refresh got there first. */
  claimRefreshToken(tokenHash: string, now: Date): Promise<boolean>;
  /** The rotated token; also records that the session was seen. */
  addRefreshToken(sessionId: string, token: StoredRefreshToken, now: Date): Promise<void>;
  revokeSession(sessionId: string, reason: SessionRevokedReason, now: Date): Promise<void>;
  revokeUserSessions(
    userId: string,
    reason: SessionRevokedReason,
    now: Date,
    exceptSessionId?: string,
  ): Promise<void>;
}
export const SESSIONS_REPOSITORY = Symbol('SessionsRepository');

export interface LockoutsRepository {
  find(identifierHash: string): Promise<Lockout | undefined>;
  save(identifierHash: string, lockout: Lockout): Promise<void>;
  clear(identifierHash: string): Promise<void>;
}
export const LOCKOUTS_REPOSITORY = Symbol('LockoutsRepository');

/** The shared AccessTokens service, behind a port. */
export interface TokenIssuer {
  issue(principal: Principal): Promise<{ token: string; expiresAt: Date }>;
}
export const TOKEN_ISSUER = Symbol('TokenIssuer');

/** The module's outbox, behind a port. */
export interface EventPublisher {
  publish(input: {
    readonly type: string;
    readonly aggregateType: string;
    readonly aggregateId: string;
    readonly sequenceNumber: number;
    readonly payload: Record<string, unknown>;
  }): Promise<string>;
}
export const EVENT_PUBLISHER = Symbol('EventPublisher');

/** The token lifetimes from AUTH_CONFIG. */
export interface SessionSettings {
  readonly refreshTokenTtlDays: number;
  readonly sessionTtlDays: number;
  readonly refreshReuseGraceSeconds: number;
}
export const SESSION_SETTINGS = Symbol('SessionSettings');

/** What the client told us about itself (X-Platform, X-App-Version). */
export interface ClientInfo {
  readonly platform: Platform;
  readonly appVersion: string | null;
}
