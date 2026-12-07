import { Module } from '@nestjs/common';
import { BUSINESS_MODULES } from './modules/index.js';

/**
 * The worker runs the same modules without HTTP: event relay, notifications,
 * settlement runs and scheduled jobs (added in later milestones).
 */
@Module({
  imports: [...BUSINESS_MODULES],
})
export class WorkerModule {}
