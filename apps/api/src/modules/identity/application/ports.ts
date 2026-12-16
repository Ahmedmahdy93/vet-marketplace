import type { FirstTouch } from '@vet/analytics-events';
import type { Language } from '@vet/i18n';
import type { Principal, StaffRole } from '../../../shared/auth/principal.js';
import type { Platform } from '../../../shared/context/work-context.js';
import type { FeatureSwitchKey } from '../../platform/index.js';
import type { SocialProvider, VerifiedIdentity } from '../domain/external-login.js';
import type { Identifier } from '../domain/identifier.js';
import type { Lockout } from '../domain/lockout.js';
import type { ConsentPurpose, ConsentRecord, ConsentSubject } from '../domain/consent.js';
import type { OtpCode, OtpPurpose } from '../domain/otp.js';
import type {
  SessionRevokedReason,
  StaffSetStatus,
  User,
  UserStatus,
  UserStatusChange,
} from '../domain/user.js';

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
  /** Null for an account opened with Google or Apple. */
  readonly passwordHash: string | null;
  readonly name: string | null;
  readonly preferredLanguage: Language;
  /** Set when a provider vouched for the email at sign-up. */
  readonly emailVerifiedAt: Date | null;
  /** Set when the account was opened with an SMS code. */
  readonly phoneVerifiedAt: Date | null;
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
  /** The live users among the ids, for other modules' member lists; erased users are left out. */
  findByIds(ids: readonly string[]): Promise<readonly User[]>;
  findPasswordHash(id: string): Promise<string | null | undefined>;
  insert(user: NewUser): Promise<User>;
  /** Applies the changes and bumps `version`. */
  update(id: string, changes: ProfileChanges): Promise<User>;
  setPasswordHash(id: string, passwordHash: string): Promise<void>;
  /**
   * Erasure (architecture doc, "Data protection"): clears the email, phone, name, password hash
   * and verification marks, sets the status to erased, drops any staff role and bumps `version`.
   * The row stays for the orders that point at it.
   */
  erase(id: string, now: Date): Promise<User>;
  /** A no-op when the email is already verified. */
  markEmailVerified(id: string, now: Date): Promise<void>;
  /** A no-op when the phone is already verified. */
  markPhoneVerified(id: string, now: Date): Promise<void>;
  staffRoleOf(userId: string): Promise<StaffRole | undefined>;
  /**
   * Moves the status from `from` to `to` and bumps `version`, while the user is still at `from`
   * and at `expectedVersion`; undefined when either changed.
   */
  setStatus(
    id: string,
    from: UserStatus,
    to: UserStatus,
    expectedVersion: number,
    now: Date,
  ): Promise<User | undefined>;
}
export const USERS_REPOSITORY = Symbol('UsersRepository');

export interface NewUserStatusChange {
  readonly userId: string;
  readonly fromStatus: StaffSetStatus;
  readonly toStatus: StaffSetStatus;
  readonly reason: string | null;
  readonly changedBy: string;
}

/** Staff suspending and reinstating accounts; the rows are append-only. */
export interface UserStatusChangesRepository {
  insert(change: NewUserStatusChange): Promise<UserStatusChange>;
  /** Oldest first. */
  list(userId: string): Promise<readonly UserStatusChange[]>;
}
export const USER_STATUS_CHANGES_REPOSITORY = Symbol('UserStatusChangesRepository');

/** Google and Apple subject ids and the users they belong to. */
export interface ExternalLoginsRepository {
  findUserId(provider: SocialProvider, subject: string): Promise<string | undefined>;
  link(provider: SocialProvider, subject: string, userId: string, now: Date): Promise<void>;
  /** Records a sign-in through the login. */
  touch(provider: SocialProvider, subject: string, now: Date): Promise<void>;
  /** Erasure: the user's Google and Apple links go. */
  deleteForUser(userId: string): Promise<void>;
}
export const EXTERNAL_LOGINS_REPOSITORY = Symbol('ExternalLoginsRepository');

/** Checks a provider's ID token; throws `identity.invalid_credentials` or `identity.sign_in_unavailable`. */
export interface IdentityTokenVerifier {
  verify(
    provider: SocialProvider,
    token: string,
    nonce: string | undefined,
  ): Promise<VerifiedIdentity>;
}
export const IDENTITY_TOKEN_VERIFIER = Symbol('IdentityTokenVerifier');

/** The Platform module's feature switches, behind a port. */
export interface FeatureSwitchReader {
  /** Throws `platform.feature_disabled` when the switch is off. */
  assertEnabled(key: FeatureSwitchKey): Promise<void>;
}
export const FEATURE_SWITCHES = Symbol('FeatureSwitches');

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
  /** Erasure: the user's sessions and their refresh tokens are deleted, not just revoked. */
  deleteUserSessions(userId: string): Promise<void>;
  /** When any of the user's sessions was last used; null when they never signed in or were erased. */
  lastSeenAt(userId: string): Promise<Date | null>;
}
export const SESSIONS_REPOSITORY = Symbol('SessionsRepository');

export interface LockoutsRepository {
  find(identifierHash: string): Promise<Lockout | undefined>;
  save(identifierHash: string, lockout: Lockout): Promise<void>;
  clear(identifierHash: string): Promise<void>;
  /** Rows whose last failure is older than `cutoff`; returns how many went. */
  deleteStaleBefore(cutoff: Date): Promise<number>;
}
export const LOCKOUTS_REPOSITORY = Symbol('LockoutsRepository');

export interface NewOtpCode {
  readonly id: string;
  readonly identifierHash: string;
  readonly purpose: OtpPurpose;
  readonly codeHash: string;
  readonly createdAt: Date;
  readonly expiresAt: Date;
}

export interface OtpCodesRepository {
  /** When codes for this purpose were sent to this identifier since `since`, for the request limits. */
  sentAtSince(identifierHash: string, purpose: OtpPurpose, since: Date): Promise<readonly Date[]>;
  insert(code: NewOtpCode): Promise<void>;
  /** The newest code of the purpose for the identifier, whatever its state. */
  findLatest(identifierHash: string, purpose: OtpPurpose): Promise<OtpCode | undefined>;
  recordWrongAttempt(id: string): Promise<void>;
  markUsed(id: string, now: Date): Promise<void>;
  delete(id: string): Promise<void>;
  /** Codes that expired before `cutoff`; returns how many went. */
  deleteExpiredBefore(cutoff: Date): Promise<number>;
}
export const OTP_CODES_REPOSITORY = Symbol('OtpCodesRepository');

export interface SmsMessage {
  /** E.164. */
  readonly to: string;
  readonly text: string;
}

/** Sends one SMS, or throws. The caller gives up after 5 s and never retries. */
export interface SmsSender {
  send(message: SmsMessage): Promise<void>;
}
export const SMS_SENDER = Symbol('SmsSender');

export interface EmailMessage {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
}

/** Sends one email, or throws. As for SMS: 5 s, no retries. Amazon SES comes with the notifications work. */
export interface EmailSender {
  send(message: EmailMessage): Promise<void>;
}
export const EMAIL_SENDER = Symbol('EmailSender');

export interface NewConsentRecord {
  readonly subject: ConsentSubject;
  readonly purpose: ConsentPurpose;
  readonly granted: boolean;
  readonly policyVersion: string;
  readonly platform: Platform;
  readonly recordedAt: Date;
}

/** Append-only consent records; see domain/consent.ts. */
export interface ConsentsRepository {
  insert(record: NewConsentRecord): Promise<void>;
  /** The subject's latest record per purpose. */
  current(subject: ConsentSubject): Promise<readonly ConsentRecord[]>;
  /** Removes every record of the subjects whose last record is older than `cutoff`; returns how many rows went. */
  deleteSubjectsInactiveBefore(cutoff: Date): Promise<number>;
}
export const CONSENTS_REPOSITORY = Symbol('ConsentsRepository');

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

/** What the client told us about itself (X-Platform, X-App-Version, X-Visitor-Id, X-First-Touch). */
export interface ClientInfo {
  readonly platform: Platform;
  readonly appVersion: string | null;
  /** The device's visitor id, whose consent choices become the user's at sign-in; null when not sent. */
  readonly visitorId: string | null;
  /**
   * Where the visitor first came from, scrubbed; only sent by a device whose visitor accepted
   * analytics. It goes on `identity.UserRegistered` when the request opens an account.
   */
  readonly firstTouch: FirstTouch | null;
}
