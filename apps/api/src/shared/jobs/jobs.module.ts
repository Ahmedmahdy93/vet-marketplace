import { type DynamicModule, Module } from '@nestjs/common';
import { JOBS_CONFIG, jobsConfig, type JobsOverrides } from './config.js';
import { JobRunner } from './job-runner.js';
import { Queues } from './queues.js';

/**
 * BullMQ on Redis (see "Background jobs" in the architecture doc). `forRoot` goes once in
 * AppModule and WorkerModule; queues open on first use, workers only where `JobRunner.start`
 * is called, which is the worker process.
 */
@Module({})
export class JobsModule {
  static forRoot(overrides: JobsOverrides = {}): DynamicModule {
    return {
      module: JobsModule,
      global: true,
      providers: [
        { provide: JOBS_CONFIG, useFactory: () => jobsConfig(process.env, overrides) },
        Queues,
        JobRunner,
      ],
      exports: [JOBS_CONFIG, Queues, JobRunner],
    };
  }
}
