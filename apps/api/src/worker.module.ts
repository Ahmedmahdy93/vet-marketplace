import { Module } from '@nestjs/common';
import { BUSINESS_MODULES } from './modules/index.js';
import { WorkContextModule } from './shared/context/index.js';
import { DatabaseModule } from './shared/database/index.js';
import { EventsModule } from './shared/events/index.js';
import { IdempotencyModule } from './shared/idempotency/index.js';
import { JobsModule } from './shared/jobs/index.js';
import { LoggingModule } from './shared/logging/index.js';
import { MessagingModule } from './shared/messaging/index.js';
import { SentryModule } from './shared/sentry/index.js';
import { StorageModule } from './shared/storage/index.js';

/**
 * The worker runs the same modules without HTTP: the outbox relay, the event consumers, and the
 * jobs the modules register (notifications, settlement runs and scheduled jobs in later
 * milestones). Each job runs in the context of the request it came from.
 */
@Module({
  imports: [
    LoggingModule.forRoot({ process: 'worker' }),
    SentryModule.forRoot({ process: 'worker' }),
    WorkContextModule,
    DatabaseModule.forRoot({ connection: 'worker' }),
    JobsModule.forRoot(),
    EventsModule.forRoot({ process: 'worker' }),
    IdempotencyModule.forRoot(),
    StorageModule.forRoot(),
    MessagingModule.forRoot(),
    ...BUSINESS_MODULES,
  ],
})
export class WorkerModule {}
