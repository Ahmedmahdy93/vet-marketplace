import { captureException, close } from '@sentry/nestjs';

export interface ErrorReportContext {
  /** The support code of the request the error belongs to. */
  readonly requestId?: string;
  /** The problem code the client received. */
  readonly code?: string;
  /** How the error surfaced: `uncaughtException`, `unhandledRejection`, a job name later. */
  readonly kind?: string;
}

/**
 * Where a failure that someone must look at goes: Sentry in production, a fake in tests. Only
 * 500s, statement timeouts, jobs that failed for good and process crashes are reported; a
 * DomainError the client can act on is not.
 */
export interface ErrorReporter {
  report(error: unknown, context?: ErrorReportContext): void;
  /** Sends what is still queued, within the timeout, and stops reporting. Called before a crash exit. */
  close(timeoutMs: number): Promise<void>;
}

export const ERROR_REPORTER = Symbol('ErrorReporter');

export class SentryErrorReporter implements ErrorReporter {
  report(error: unknown, context: ErrorReportContext = {}): void {
    const tags: Record<string, string> = {};
    if (context.requestId !== undefined) tags.requestId = context.requestId;
    if (context.code !== undefined) tags.code = context.code;
    if (context.kind !== undefined) tags.kind = context.kind;
    captureException(error, { tags });
  }

  async close(timeoutMs: number): Promise<void> {
    await close(timeoutMs);
  }
}
