import type { Request } from 'express';
import { type LevelWithSilent, type LoggerOptions, stdSerializers, stdTimeFunctions } from 'pino';
import type { Options as HttpLoggerOptions } from 'pino-http';
import { contextOf } from '../http/request-context.js';

export type ProcessName = 'api' | 'worker';

export interface LoggingSettings {
  readonly process: ProcessName;
  readonly level: LevelWithSilent;
  /** Human-readable coloured lines for a terminal; JSON lines otherwise, which is what CloudWatch gets. */
  readonly pretty: boolean;
}

const LEVELS: readonly LevelWithSilent[] = [
  'fatal',
  'error',
  'warn',
  'info',
  'debug',
  'trace',
  'silent',
];

/** LOG_LEVEL (default info) and LOG_PRETTY (default: on in a terminal outside production). */
export function loggingSettings(
  process: ProcessName,
  env: NodeJS.ProcessEnv = globalThis.process.env,
  isTerminal: boolean = globalThis.process.stdout.isTTY,
): LoggingSettings {
  const level = env.LOG_LEVEL ?? 'info';
  if (!LEVELS.includes(level as LevelWithSilent)) {
    throw new Error(`LOG_LEVEL must be one of ${LEVELS.join(', ')}, not "${level}"`);
  }
  const pretty =
    env.LOG_PRETTY === undefined
      ? env.NODE_ENV !== 'production' && isTerminal
      : env.LOG_PRETTY === '1' || env.LOG_PRETTY === 'true';
  return { process, level: level as LevelWithSilent, pretty };
}

/**
 * Keys whose values never reach a log line, at any of the first four levels of a logged object
 * (see "Logging and alerts" in the architecture doc): credentials, one-time codes, tokens and
 * the personal contact data of buyers and sellers. Request and response bodies are never logged.
 */
export const REDACTED_KEYS: readonly string[] = [
  'password',
  'passwordHash',
  'newPassword',
  'currentPassword',
  'otp',
  'otpCode',
  'token',
  'accessToken',
  'refreshToken',
  'idToken',
  'secret',
  'apiKey',
  'authorization',
  'cookie',
  'phone',
  'phoneNumber',
  'mobile',
  'email',
  'address',
  'addressLine',
  'street',
];

const DEPTHS = ['', '*.', '*.*.', '*.*.*.'];

export const REDACT_PATHS: readonly string[] = [
  ...REDACTED_KEYS.flatMap((key) => DEPTHS.map((depth) => `${depth}${key}`)),
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
];

export const REDACTED = '[redacted]';

/** pino options shared by the API and the worker. */
export function pinoOptions(settings: LoggingSettings): LoggerOptions {
  return {
    level: settings.level,
    // `process` says which service wrote the line; the ECS task id comes with the log stream.
    base: { process: settings.process },
    timestamp: stdTimeFunctions.isoTime,
    redact: { paths: [...REDACT_PATHS], censor: REDACTED },
    serializers: { err: stdSerializers.errWithCause },
  };
}

/** The path without its query string: search terms and other parameters stay out of the log. */
function pathOf(url: string | undefined): string {
  return url?.split('?')[0] ?? '';
}

/**
 * pino-http options for the API: every line written while a request is handled carries
 * `requestId` (the X-Request-Id of the response and the `requestId` of a problem response), and
 * the request's completion line carries only the method, the path and the status.
 */
export function httpLoggingOptions(settings: LoggingSettings): HttpLoggerOptions {
  return {
    ...pinoOptions(settings),
    genReqId: (req) => contextOf(req as Request).requestId,
    customAttributeKeys: { reqId: 'requestId' },
    // Lines inside the request get the id only; the completion line gets the serialized request.
    quietReqLogger: true,
    serializers: {
      req: (req: { method?: string; url?: string }) => ({
        method: req.method,
        path: pathOf(req.url),
      }),
      res: (res: { statusCode?: number }) => ({ statusCode: res.statusCode }),
    },
    customLogLevel: (_req, res, error) =>
      error !== undefined || res.statusCode >= 500
        ? 'error'
        : res.statusCode >= 400
          ? 'warn'
          : 'info',
    customSuccessMessage: (req, res) =>
      `${req.method ?? ''} ${pathOf(req.url)} ${String(res.statusCode)}`,
    customErrorMessage: (req, res) =>
      `${req.method ?? ''} ${pathOf(req.url)} ${String(res.statusCode)}`,
    // The load balancer's health checks would drown everything else.
    autoLogging: { ignore: (req) => pathOf(req.url) === '/v1/health' },
  };
}
