import { describe, expect, it } from 'vitest';
import { sentryOptions } from './sentry-options.js';

describe('Sentry options', () => {
  it('stays disabled without a DSN, and turns on with one', () => {
    expect(sentryOptions('api', {})).toMatchObject({ enabled: false, dsn: undefined });
    expect(sentryOptions('api', { SENTRY_DSN: '' }).enabled).toBe(false);
    expect(
      sentryOptions('worker', {
        SENTRY_DSN: 'https://key@sentry.example/1',
        APP_ENV: 'staging',
        APP_VERSION: '2026.12.07',
      }),
    ).toMatchObject({
      enabled: true,
      environment: 'staging',
      release: '2026.12.07',
      initialScope: { tags: { process: 'worker' } },
    });
  });

  it('collects no personal data', () => {
    const options = sentryOptions('api', { SENTRY_DSN: 'https://key@sentry.example/1' });
    expect(options.includeLocalVariables).toBe(false);
    expect(options.dataCollection).toEqual({
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      queues: false,
      stackFrameVariables: false,
    });
  });

  it('sends errors only: no tracing instrumentation, and crashes exit through our own handler', () => {
    const options = sentryOptions('api', {});
    expect(options.enableOpenTelemetrySetup).toBe(false);
    expect(options.defaultIntegrations).toBe(false);
    const names = (options.integrations as { name: string }[]).map((i) => i.name);
    expect(names).toEqual([
      'EventFilters',
      'FunctionToString',
      'LinkedErrors',
      'Dedupe',
      'ContextLines',
      'Context',
      'Modules',
    ]);
    expect(options.tracesSampleRate).toBeUndefined();
  });
});
