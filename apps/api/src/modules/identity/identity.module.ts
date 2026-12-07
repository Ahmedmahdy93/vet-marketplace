import { Module } from '@nestjs/common';
import { AccessTokens } from '../../shared/auth/access-tokens.js';
import { AUTH_CONFIG, type AuthConfig } from '../../shared/auth/config.js';
import { DatabaseModule } from '../../shared/database/database.module.js';
import { ModuleDatabase } from '../../shared/database/module-database.js';
import { UNIT_OF_WORK, type UnitOfWork } from '../../shared/database/unit-of-work.js';
import { EventsModule } from '../../shared/events/events.module.js';
import { ModuleOutbox } from '../../shared/events/module-outbox.js';
import { AuthController } from './api/auth.controller.js';
import { MeController } from './api/me.controller.js';
import { Account } from './application/account.js';
import {
  EVENT_PUBLISHER,
  type EventPublisher,
  LOCKOUTS_REPOSITORY,
  type LockoutsRepository,
  PASSWORD_HASHER,
  type PasswordHasher,
  SESSION_SETTINGS,
  type SessionSettings,
  SESSIONS_REPOSITORY,
  type SessionsRepository,
  TOKEN_ISSUER,
  type TokenIssuer,
  USERS_REPOSITORY,
  type UsersRepository,
} from './application/ports.js';
import { RefreshSession } from './application/refresh-session.js';
import { SessionOpener } from './application/sessions.js';
import { SignIn } from './application/sign-in.js';
import { SignUp } from './application/sign-up.js';
import { Argon2PasswordHasher } from './infrastructure/argon2-password-hasher.js';
import type { DB } from './infrastructure/database.types.js';
import {
  KyselyLockoutsRepository,
  KyselySessionsRepository,
  KyselyUsersRepository,
} from './infrastructure/identity.repositories.js';

/**
 * Identity: users, credentials, sessions, staff roles (see "Modules and boundaries" in the
 * architecture doc). Use cases are plain classes wired here, so `application/` stays free
 * of the framework.
 */
@Module({
  imports: [DatabaseModule.forModule('identity'), EventsModule.forModule('identity')],
  controllers: [AuthController, MeController],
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
    { provide: PASSWORD_HASHER, useClass: Argon2PasswordHasher },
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
      ) => new SessionOpener(users, sessions, tokens, settings),
      inject: [USERS_REPOSITORY, SESSIONS_REPOSITORY, TOKEN_ISSUER, SESSION_SETTINGS],
    },
    {
      provide: SignUp,
      useFactory: (
        users: UsersRepository,
        hasher: PasswordHasher,
        uow: UnitOfWork,
        events: EventPublisher,
      ) => new SignUp(users, hasher, uow, events),
      inject: [USERS_REPOSITORY, PASSWORD_HASHER, UNIT_OF_WORK, EVENT_PUBLISHER],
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
        hasher: PasswordHasher,
        uow: UnitOfWork,
      ) => new Account(users, sessions, hasher, uow),
      inject: [USERS_REPOSITORY, SESSIONS_REPOSITORY, PASSWORD_HASHER, UNIT_OF_WORK],
    },
  ],
})
export class IdentityModule {}
