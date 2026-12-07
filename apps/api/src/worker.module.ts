import { Module } from '@nestjs/common';
import { BUSINESS_MODULES } from './modules/index.js';
import { DatabaseModule } from './shared/database/index.js';
import { LoggingModule } from './shared/logging/index.js';
import { SentryModule } from './shared/sentry/index.js';

/**
 * The worker runs the same modules without HTTP: event relay, notifications,
 * settlement runs and scheduled jobs (added in later milestones).
 */
@Module({
  imports: [
    LoggingModule.forRoot({ process: 'worker' }),
    SentryModule.forRoot({ process: 'worker' }),
    DatabaseModule.forRoot({ connection: 'worker' }),
    ...BUSINESS_MODULES,
  ],
})
export class WorkerModule {}
