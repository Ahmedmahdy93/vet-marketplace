import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { BUSINESS_MODULES } from './modules/index.js';
import { AuthGuard, AuthModule } from './shared/auth/index.js';
import { WorkContextModule } from './shared/context/index.js';
import { DatabaseModule } from './shared/database/index.js';
import { EventsModule } from './shared/events/index.js';
import { IdempotencyModule } from './shared/idempotency/index.js';
import { HealthController } from './shared/health/health.controller.js';
import { JobsModule } from './shared/jobs/index.js';
import { LoggingModule } from './shared/logging/index.js';
import { MessagingModule } from './shared/messaging/index.js';
import { SentryModule } from './shared/sentry/index.js';
import { StorageModule, UploadsController } from './shared/storage/index.js';
import { ProblemDetailsFilter } from './shared/http/problem-details.filter.js';
import { RequestValidationPipe } from './shared/http/request-validation.pipe.js';

@Module({
  imports: [
    LoggingModule.forRoot({ process: 'api' }),
    SentryModule.forRoot({ process: 'api' }),
    WorkContextModule,
    AuthModule,
    DatabaseModule.forRoot({ connection: 'api' }),
    JobsModule.forRoot(),
    EventsModule.forRoot({ process: 'api' }),
    IdempotencyModule.forRoot(),
    StorageModule.forRoot(),
    MessagingModule.forRoot(),
    // Default rate limit for every route: 100 requests a minute per client.
    // Sign-in and other sensitive routes will set stricter limits.
    ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 100 }]),
    ...BUSINESS_MODULES,
  ],
  controllers: [HealthController, UploadsController],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    // After the rate limit: every route needs a bearer token unless it is @Public().
    { provide: APP_GUARD, useClass: AuthGuard },
    // Every parameter declared with a schema is validated; every error becomes problem details.
    { provide: APP_PIPE, useClass: RequestValidationPipe },
    { provide: APP_FILTER, useClass: ProblemDetailsFilter },
  ],
})
export class AppModule {}
