import { type DynamicModule, Module } from '@nestjs/common';
import { init } from '@sentry/nestjs';
import type { ProcessName } from '../logging/index.js';
import { ERROR_REPORTER, SentryErrorReporter } from './error-reporter.js';
import { sentryOptions } from './sentry-options.js';

/** Starts the Sentry SDK and provides the ErrorReporter port. Once in AppModule and WorkerModule. */
@Module({})
export class SentryModule {
  static forRoot(options: { process: ProcessName }): DynamicModule {
    return {
      module: SentryModule,
      global: true,
      providers: [
        {
          provide: ERROR_REPORTER,
          useFactory: () => {
            init(sentryOptions(options.process));
            return new SentryErrorReporter();
          },
        },
      ],
      exports: [ERROR_REPORTER],
    };
  }
}
