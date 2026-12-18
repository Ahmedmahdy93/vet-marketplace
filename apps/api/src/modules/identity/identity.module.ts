import { Module } from '@nestjs/common';
import { AccessTokens } from '../../shared/auth/access-tokens.js';
import { AuthModule } from '../../shared/auth/auth.module.js';
import { AUTH_CONFIG, type AuthConfig } from '../../shared/auth/config.js';
import { DatabaseModule } from '../../shared/database/database.module.js';
import { ModuleDatabase } from '../../shared/database/module-database.js';
import { UNIT_OF_WORK, type UnitOfWork } from '../../shared/database/unit-of-work.js';
import { EventsModule } from '../../shared/events/events.module.js';
import { ModuleOutbox } from '../../shared/events/module-outbox.js';
import { MESSAGE_SENDERS, type MessageSenders } from '../../shared/messaging/index.js';
import { FeatureSwitches, PlatformModule } from '../platform/index.js';
import { AdminUsersController } from './api/admin-users.controller.js';
import { AuthController } from './api/auth.controller.js';
import { ConsentsController } from './api/consents.controller.js';
import { MeController } from './api/me.controller.js';
import { Account } from './application/account.js';
import { Consents } from './application/consents.js';
import { ContactDirectory } from './application/contact-directory.js';
import { UserAdministration } from './application/user-administration.js';
import { UserDirectory } from './application/user-directory.js';
import { RequestOtp, VerifyOtp } from './application/otp-sign-in.js';
import { ConfirmPasswordReset, RequestPasswordReset } from './application/password-reset.js';
import {
  CONSENTS_REPOSITORY,
  type ConsentsRepository,
  EMAIL_SENDER,
  type EmailSender,
  EVENT_PUBLISHER,
  type EventPublisher,
  EXTERNAL_LOGINS_REPOSITORY,
  type ExternalLoginsRepository,
  FEATURE_SWITCHES,
  type FeatureSwitchReader,
  IDENTITY_TOKEN_VERIFIER,
  type IdentityTokenVerifier,
  LOCKOUTS_REPOSITORY,
  type LockoutsRepository,
  OTP_CODES_REPOSITORY,
  type OtpCodesRepository,
  PASSWORD_HASHER,
  type PasswordHasher,
  SESSION_SETTINGS,
  type SessionSettings,
  SESSIONS_REPOSITORY,
  type SessionsRepository,
  SMS_SENDER,
  type SmsSender,
  TOKEN_ISSUER,
  type TokenIssuer,
  USER_STATUS_CHANGES_REPOSITORY,
  USERS_REPOSITORY,
  type UsersRepository,
  type UserStatusChangesRepository,
} from './application/ports.js';
import { RefreshSession } from './application/refresh-session.js';
import { SessionOpener } from './application/sessions.js';
import { SignInWithProvider } from './application/sign-in-with-provider.js';
import { SignIn } from './application/sign-in.js';
import { SignUp } from './application/sign-up.js';
import { Argon2PasswordHasher } from './infrastructure/argon2-password-hasher.js';
import type { DB } from './infrastructure/database.types.js';
import { IdentityMaintenance } from './infrastructure/identity-maintenance.js';
import { ChannelEmailSender } from './infrastructure/email-sender.js';
import {
  KyselyConsentsRepository,
  KyselyExternalLoginsRepository,
  KyselyLockoutsRepository,
  KyselyOtpCodesRepository,
  KyselySessionsRepository,
  KyselyUsersRepository,
  KyselyUserStatusChangesRepository,
} from './infrastructure/identity.repositories.js';
import { ChannelSmsSender } from './infrastructure/sms-sender.js';
import { OpenIdTokenVerifier } from './infrastructure/openid-token-verifier.js';
import {
  SOCIAL_SIGN_IN_CONFIG,
  type SocialSignInConfig,
  socialSignInConfig,
} from './infrastructure/social-sign-in.config.js';

/**
 * Identity: users, credentials, sessions, staff roles (see "Modules and boundaries" in the
 * architecture doc), and staff suspending and reinstating accounts. Publishes UserRegistered,
 * SignUpRepeated, UserErased, UserSuspended, UserReinstated and AuditRecorded. Use cases are plain
 * classes wired here, so `application/` stays free of the framework.
 */
@Module({
  imports: [
    // Sign-in issues access tokens: the module names that need itself, so the worker has it too.
    AuthModule,
    DatabaseModule.forModule('identity'),
    EventsModule.forModule('identity'),
    PlatformModule,
  ],
  controllers: [AuthController, MeController, ConsentsController, AdminUsersController],
  exports: [Consents, UserDirectory, ContactDirectory],
  providers: [
    {
      provide: USERS_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyUsersRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: SESSIONS_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselySessionsRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: LOCKOUTS_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyLockoutsRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: EXTERNAL_LOGINS_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyExternalLoginsRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: OTP_CODES_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyOtpCodesRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: CONSENTS_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyConsentsRepository(db),
      inject: [ModuleDatabase],
    },
    { provide: PASSWORD_HASHER, useClass: Argon2PasswordHasher },
    {
      provide: SMS_SENDER,
      useFactory: (senders: MessageSenders) => new ChannelSmsSender(senders.sms),
      inject: [MESSAGE_SENDERS],
    },
    {
      provide: EMAIL_SENDER,
      useFactory: (senders: MessageSenders) => new ChannelEmailSender(senders.email),
      inject: [MESSAGE_SENDERS],
    },
    {
      provide: Consents,
      useFactory: (consents: ConsentsRepository, uow: UnitOfWork) => new Consents(consents, uow),
      inject: [CONSENTS_REPOSITORY, UNIT_OF_WORK],
    },
    {
      provide: UserDirectory,
      useFactory: (users: UsersRepository) => new UserDirectory(users),
      inject: [USERS_REPOSITORY],
    },
    {
      provide: ContactDirectory,
      useFactory: (users: UsersRepository) => new ContactDirectory(users),
      inject: [USERS_REPOSITORY],
    },
    {
      provide: USER_STATUS_CHANGES_REPOSITORY,
      useFactory: (db: ModuleDatabase<DB>) => new KyselyUserStatusChangesRepository(db),
      inject: [ModuleDatabase],
    },
    {
      provide: UserAdministration,
      useFactory: (
        users: UsersRepository,
        sessions: SessionsRepository,
        changes: UserStatusChangesRepository,
        uow: UnitOfWork,
        events: EventPublisher,
      ) => new UserAdministration(users, sessions, changes, uow, events),
      inject: [
        USERS_REPOSITORY,
        SESSIONS_REPOSITORY,
        USER_STATUS_CHANGES_REPOSITORY,
        UNIT_OF_WORK,
        EVENT_PUBLISHER,
      ],
    },
    { provide: SOCIAL_SIGN_IN_CONFIG, useFactory: () => socialSignInConfig() },
    {
      provide: IDENTITY_TOKEN_VERIFIER,
      useFactory: (config: SocialSignInConfig) => new OpenIdTokenVerifier(config),
      inject: [SOCIAL_SIGN_IN_CONFIG],
    },
    { provide: FEATURE_SWITCHES, useExisting: FeatureSwitches },
    { provide: TOKEN_ISSUER, useExisting: AccessTokens },
    { provide: EVENT_PUBLISHER, useExisting: ModuleOutbox },
    {
      provide: SESSION_SETTINGS,
      useFactory: (config: AuthConfig): SessionSettings => ({
        refreshTokenTtlDays: config.refreshTokenTtlDays,
        sessionTtlDays: config.sessionTtlDays,
        refreshReuseGraceSeconds: config.refreshReuseGraceSeconds,
      }),
      inject: [AUTH_CONFIG],
    },
    {
      provide: SessionOpener,
      useFactory: (
        users: UsersRepository,
        sessions: SessionsRepository,
        tokens: TokenIssuer,
        settings: SessionSettings,
        consents: Consents,
      ) => new SessionOpener(users, sessions, tokens, settings, consents),
      inject: [USERS_REPOSITORY, SESSIONS_REPOSITORY, TOKEN_ISSUER, SESSION_SETTINGS, Consents],
    },
    {
      provide: SignUp,
      useFactory: (
        users: UsersRepository,
        hasher: PasswordHasher,
        uow: UnitOfWork,
        events: EventPublisher,
        consents: Consents,
      ) => new SignUp(users, hasher, uow, events, consents),
      inject: [USERS_REPOSITORY, PASSWORD_HASHER, UNIT_OF_WORK, EVENT_PUBLISHER, Consents],
    },
    {
      provide: SignIn,
      useFactory: (
        users: UsersRepository,
        lockouts: LockoutsRepository,
        hasher: PasswordHasher,
        uow: UnitOfWork,
        opener: SessionOpener,
      ) => new SignIn(users, lockouts, hasher, uow, opener),
      inject: [USERS_REPOSITORY, LOCKOUTS_REPOSITORY, PASSWORD_HASHER, UNIT_OF_WORK, SessionOpener],
    },
    {
      provide: SignInWithProvider,
      useFactory: (
        users: UsersRepository,
        externalLogins: ExternalLoginsRepository,
        verifier: IdentityTokenVerifier,
        features: FeatureSwitchReader,
        uow: UnitOfWork,
        events: EventPublisher,
        opener: SessionOpener,
      ) => new SignInWithProvider(users, externalLogins, verifier, features, uow, events, opener),
      inject: [
        USERS_REPOSITORY,
        EXTERNAL_LOGINS_REPOSITORY,
        IDENTITY_TOKEN_VERIFIER,
        FEATURE_SWITCHES,
        UNIT_OF_WORK,
        EVENT_PUBLISHER,
        SessionOpener,
      ],
    },
    {
      provide: RequestOtp,
      useFactory: (
        codes: OtpCodesRepository,
        sms: SmsSender,
        features: FeatureSwitchReader,
        uow: UnitOfWork,
      ) => new RequestOtp(codes, sms, features, uow),
      inject: [OTP_CODES_REPOSITORY, SMS_SENDER, FEATURE_SWITCHES, UNIT_OF_WORK],
    },
    {
      provide: VerifyOtp,
      useFactory: (
        users: UsersRepository,
        codes: OtpCodesRepository,
        features: FeatureSwitchReader,
        uow: UnitOfWork,
        events: EventPublisher,
        opener: SessionOpener,
      ) => new VerifyOtp(users, codes, features, uow, events, opener),
      inject: [
        USERS_REPOSITORY,
        OTP_CODES_REPOSITORY,
        FEATURE_SWITCHES,
        UNIT_OF_WORK,
        EVENT_PUBLISHER,
        SessionOpener,
      ],
    },
    {
      provide: RequestPasswordReset,
      useFactory: (
        users: UsersRepository,
        codes: OtpCodesRepository,
        sms: SmsSender,
        email: EmailSender,
        uow: UnitOfWork,
      ) => new RequestPasswordReset(users, codes, sms, email, uow),
      inject: [USERS_REPOSITORY, OTP_CODES_REPOSITORY, SMS_SENDER, EMAIL_SENDER, UNIT_OF_WORK],
    },
    {
      provide: ConfirmPasswordReset,
      useFactory: (
        users: UsersRepository,
        codes: OtpCodesRepository,
        lockouts: LockoutsRepository,
        hasher: PasswordHasher,
        sessions: SessionsRepository,
        uow: UnitOfWork,
      ) => new ConfirmPasswordReset(users, codes, lockouts, hasher, sessions, uow),
      inject: [
        USERS_REPOSITORY,
        OTP_CODES_REPOSITORY,
        LOCKOUTS_REPOSITORY,
        PASSWORD_HASHER,
        SESSIONS_REPOSITORY,
        UNIT_OF_WORK,
      ],
    },
    IdentityMaintenance,
    {
      provide: RefreshSession,
      useFactory: (
        users: UsersRepository,
        sessions: SessionsRepository,
        uow: UnitOfWork,
        opener: SessionOpener,
        settings: SessionSettings,
      ) => new RefreshSession(users, sessions, uow, opener, settings),
      inject: [
        USERS_REPOSITORY,
        SESSIONS_REPOSITORY,
        UNIT_OF_WORK,
        SessionOpener,
        SESSION_SETTINGS,
      ],
    },
    {
      provide: Account,
      useFactory: (
        users: UsersRepository,
        sessions: SessionsRepository,
        externalLogins: ExternalLoginsRepository,
        hasher: PasswordHasher,
        uow: UnitOfWork,
        events: EventPublisher,
      ) => new Account(users, sessions, externalLogins, hasher, uow, events),
      inject: [
        USERS_REPOSITORY,
        SESSIONS_REPOSITORY,
        EXTERNAL_LOGINS_REPOSITORY,
        PASSWORD_HASHER,
        UNIT_OF_WORK,
        EVENT_PUBLISHER,
      ],
    },
  ],
})
export class IdentityModule {}
