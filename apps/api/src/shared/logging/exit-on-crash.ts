import type { Logger } from 'nestjs-pino';

/**
 * An uncaught exception or an unhandled rejection leaves the process in an unknown state, so it
 * logs at fatal level and exits with code 1: ECS then starts a fresh task. (Sentry's flush is
 * added with the Sentry setup.)
 */
export function exitOnCrash(
  logger: Logger,
  exit: (code: number) => void = (code) => process.exit(code),
): void {
  const crash = (kind: string) => (error: unknown) => {
    logger.fatal({ err: error, kind }, 'process crashed');
    exit(1);
  };
  process.on('uncaughtException', crash('uncaughtException'));
  process.on('unhandledRejection', crash('unhandledRejection'));
}
