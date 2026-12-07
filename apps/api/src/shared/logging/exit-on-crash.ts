import type { Logger } from 'nestjs-pino';
import type { ErrorReporter } from '../sentry/error-reporter.js';

/** The process, or a stand-in for it in tests. */
export interface CrashSource {
  on(event: 'uncaughtException' | 'unhandledRejection', handler: (error: unknown) => void): unknown;
}

/**
 * An uncaught exception or an unhandled rejection leaves the process in an unknown state, so it
 * logs at fatal level, reports to Sentry, waits up to two seconds for the report to leave, and
 * exits with code 1: ECS then starts a fresh task (see "Logging and alerts").
 */
export function exitOnCrash(
  logger: Logger,
  reporter: ErrorReporter,
  source: CrashSource = process,
  exit: (code: number) => void = (code) => process.exit(code),
): void {
  const crash = (kind: 'uncaughtException' | 'unhandledRejection') => (error: unknown) => {
    logger.fatal({ err: error, kind }, 'process crashed');
    reporter.report(error, { kind });
    void reporter.close(2_000).finally(() => {
      exit(1);
    });
  };
  source.on('uncaughtException', crash('uncaughtException'));
  source.on('unhandledRejection', crash('unhandledRejection'));
}
