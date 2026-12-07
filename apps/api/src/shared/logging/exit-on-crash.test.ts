import { EventEmitter } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { describe, expect, it, vi } from 'vitest';
import type { Logger } from 'nestjs-pino';
import type { ErrorReporter } from '../sentry/error-reporter.js';
import { exitOnCrash } from './exit-on-crash.js';

describe('exitOnCrash', () => {
  it('logs at fatal level, reports, waits for Sentry and exits with code 1', async () => {
    const calls: string[] = [];
    const fatal = vi.fn(() => {
      calls.push('fatal');
    });
    const logger = { fatal } as unknown as Logger;
    const report = vi.fn(() => {
      calls.push('report');
    });
    const close = vi.fn(async (timeoutMs: number) => {
      calls.push(`close ${String(timeoutMs)}`);
      await sleep(5);
    });
    const reporter: ErrorReporter = { report, close };
    const exit = vi.fn((code: number) => {
      calls.push(`exit ${String(code)}`);
    });
    const source = new EventEmitter();

    exitOnCrash(logger, reporter, source, exit);
    const error = new Error('boom');
    source.emit('uncaughtException', error);
    await vi.waitFor(() => {
      expect(exit).toHaveBeenCalledWith(1);
    });

    expect(calls).toEqual(['fatal', 'report', 'close 2000', 'exit 1']);
    expect(fatal).toHaveBeenCalledWith(
      { err: error, kind: 'uncaughtException' },
      'process crashed',
    );
    expect(report).toHaveBeenCalledWith(error, { kind: 'uncaughtException' });

    source.emit('unhandledRejection', 'reason');
    await vi.waitFor(() => {
      expect(exit).toHaveBeenCalledTimes(2);
    });
    expect(report).toHaveBeenLastCalledWith('reason', { kind: 'unhandledRejection' });
  });
});
