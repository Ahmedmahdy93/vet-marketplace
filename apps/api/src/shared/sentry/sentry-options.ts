import {
  contextLinesIntegration,
  dedupeIntegration,
  eventFiltersIntegration,
  functionToStringIntegration,
  linkedErrorsIntegration,
  modulesIntegration,
  nodeContextIntegration,
  type NodeOptions,
} from '@sentry/nestjs';
import type { ProcessName } from '../logging/index.js';

/**
 * Sentry with personal data collection off (see "Logging and alerts" in the architecture doc):
 * no user info, cookies, headers, bodies, query strings, database query data, queue arguments or
 * stack-frame variables. Without SENTRY_DSN the SDK stays disabled, which is the case locally and
 * in tests. Only errors are sent: no tracing, no OpenTelemetry instrumentation, and the process
 * exits on its own crash handler rather than Sentry's.
 */
export function sentryOptions(
  processName: ProcessName,
  env: NodeJS.ProcessEnv = process.env,
): NodeOptions {
  const dsn = env.SENTRY_DSN;
  return {
    dsn,
    enabled: dsn !== undefined && dsn !== '',
    environment: env.APP_ENV ?? env.NODE_ENV ?? 'development',
    // The image tag the deploy sets; undefined locally.
    release: env.APP_VERSION,
    initialScope: { tags: { process: processName } },
    // Sentry 11 has no sendDefaultPii any more: dataCollection is the one switch, all off.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      queues: false,
      stackFrameVariables: false,
    },
    includeLocalVariables: false,
    enableOpenTelemetrySetup: false,
    defaultIntegrations: false,
    integrations: [
      eventFiltersIntegration(),
      functionToStringIntegration(),
      linkedErrorsIntegration(),
      dedupeIntegration(),
      contextLinesIntegration(),
      nodeContextIntegration(),
      modulesIntegration(),
    ],
  };
}
