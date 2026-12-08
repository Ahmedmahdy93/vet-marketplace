import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Inject,
  Logger,
} from '@nestjs/common';
import {
  DomainError,
  type DomainErrorItem,
  type ErrorCode,
  type ErrorParams,
  errorDefinition,
  isValidationIssueCode,
  PROBLEM_TYPE_BASE,
  type ProblemDetails,
  type ProblemError,
  type ValidationIssueCode,
} from '@vet/contracts';
import { errorText, type Language, validationIssueText } from '@vet/i18n';
import type { Request, Response } from 'express';
import { DatabaseUnavailableError } from '../database/unit-of-work.js';
import { ERROR_REPORTER, type ErrorReporter } from '../sentry/error-reporter.js';
import { contextOf } from './request-context.js';
import { RequestValidationError, type SchemaIssue } from './request-validation.pipe.js';

/** NestJS and body-parser errors map by status to a common code; anything else is a 500. */
const CODES_BY_STATUS: Partial<Record<number, ErrorCode>> = {
  400: 'common.malformed_request',
  401: 'common.unauthenticated',
  403: 'common.forbidden',
  404: 'common.not_found',
  413: 'common.payload_too_large',
  415: 'common.unsupported_media_type',
  429: 'common.rate_limited',
  503: 'common.service_unavailable',
};

const BODY_LIMIT_BYTES = 102_400; // body-parser's default, until Infrastructure sets its own

interface Classified {
  code: ErrorCode;
  params: ErrorParams;
  errors?: ProblemError[];
  level: 'warn' | 'error';
}

/**
 * Renders every error as RFC 9457 problem details in the request's language (see "Error
 * handling"). No stack trace, SQL or provider text leaves the API: a 500 is logged here with
 * its stack and the client gets the generic message plus the request id.
 */
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemDetailsFilter.name);

  constructor(@Inject(ERROR_REPORTER) private readonly reporter: ErrorReporter) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();
    const { requestId, language } = contextOf(req);

    const classified = classify(exception, res, language);
    const { status } = errorDefinition(classified.code);
    const text = errorText(language, classified.code, classified.params);

    const body: ProblemDetails = {
      type: `${PROBLEM_TYPE_BASE}${classified.code}`,
      title: text.title,
      status,
      detail: text.detail,
      code: classified.code,
      requestId,
    };
    if (Object.keys(classified.params).length > 0) body.params = classified.params;
    if (classified.errors) body.errors = classified.errors;

    // pino adds the request id to the line. A 500 logs the exception; so does a DomainError that
    // wraps a cause, such as the database error behind a 503.
    const line: Record<string, unknown> = { msg: 'request failed', status, code: classified.code };
    if (
      classified.level === 'error' ||
      (exception instanceof Error && exception.cause !== undefined)
    ) {
      line.err = exception;
    }
    if (classified.level === 'error') this.logger.error(line);
    else this.logger.warn(line);
    // Sentry gets what nobody expected: 500s and statement timeouts. A DomainError the client can
    // act on, or a busy database that a retry resolves, is only logged.
    if (status === 500 || isStatementTimeout(exception)) {
      this.reporter.report(exception, { requestId, code: classified.code });
    }

    if (status === 401) res.setHeader('WWW-Authenticate', 'Bearer');
    const retryAfter = classified.params.retryAfterSeconds;
    if ((status === 429 || status === 503) && typeof retryAfter === 'number') {
      res.setHeader('Retry-After', String(retryAfter));
    }
    res
      .status(status)
      .set('Content-Type', 'application/problem+json; charset=utf-8')
      .send(JSON.stringify(body));
  }
}

function isStatementTimeout(exception: unknown): boolean {
  return exception instanceof DatabaseUnavailableError && exception.sqlState === '57014';
}

/** `instanceof` alone would narrow to `DomainError<any>`; this keeps the code typed. */
function isDomainError(exception: unknown): exception is DomainError {
  return exception instanceof DomainError;
}

function classify(exception: unknown, res: Response, language: Language): Classified {
  if (isDomainError(exception)) {
    const level = errorDefinition(exception.code).status >= 500 ? 'error' : 'warn';
    const classified: Classified = { code: exception.code, params: exception.params, level };
    if (exception.errors.length > 0) {
      classified.errors = exception.errors.map((item) => domainErrorItem(item, language));
    }
    return classified;
  }
  if (exception instanceof RequestValidationError) {
    const errors = validationErrors(exception, language);
    return {
      code: 'common.validation_failed',
      params: { count: errors.length },
      errors,
      level: 'warn',
    };
  }
  const status = statusOf(exception);
  const code = status === undefined ? undefined : CODES_BY_STATUS[status];
  if (code) return { code, params: paramsFor(code, exception, res), level: 'warn' };
  return { code: 'common.internal_error', params: {}, level: 'error' };
}

/** The status of a NestJS HttpException, or of an http-errors object such as body-parser's. */
function statusOf(exception: unknown): number | undefined {
  if (exception instanceof HttpException) return exception.getStatus();
  if (typeof exception === 'object' && exception !== null && 'expose' in exception) {
    const status = 'status' in exception ? exception.status : undefined;
    if (typeof status === 'number' && status >= 400 && status <= 599) return status;
  }
  return undefined;
}

function paramsFor(code: ErrorCode, exception: unknown, res: Response): ErrorParams {
  switch (code) {
    case 'common.rate_limited':
    case 'common.service_unavailable': {
      const header = Number(res.getHeader('Retry-After'));
      return {
        retryAfterSeconds:
          Number.isFinite(header) && header > 0 ? header : code === 'common.rate_limited' ? 60 : 2,
      };
    }
    case 'common.payload_too_large': {
      const limit =
        typeof exception === 'object' && exception !== null && 'limit' in exception
          ? exception.limit
          : undefined;
      return { maxBytes: typeof limit === 'number' ? limit : BODY_LIMIT_BYTES };
    }
    default:
      return {};
  }
}

type ZodLikeIssue = SchemaIssue & {
  code?: unknown;
  expected?: unknown;
  minimum?: unknown;
  maximum?: unknown;
  format?: unknown;
  keys?: unknown;
};

function validationErrors(error: RequestValidationError, language: Language): ProblemError[] {
  const items: ProblemError[] = [];
  for (const issue of error.issues as readonly ZodLikeIssue[]) {
    const path = (issue.path ?? []).map((segment) =>
      typeof segment === 'object' ? segment.key : segment,
    );
    if (issue.code === 'unrecognized_keys' && Array.isArray(issue.keys)) {
      for (const key of issue.keys) {
        if (typeof key === 'string') {
          items.push(
            problemError([...path, key], 'validation.unrecognized_key', { key }, language),
          );
        }
      }
      continue;
    }
    const [code, params] = reasonOf(issue, valueAt(error.input, path));
    items.push(problemError(path, code, params, language));
  }
  return items;
}

function reasonOf(issue: ZodLikeIssue, value: unknown): [ValidationIssueCode, ErrorParams] {
  switch (issue.code) {
    case 'invalid_type':
      return value === undefined
        ? ['validation.required', {}]
        : ['validation.invalid_type', { expected: String(issue.expected) }];
    case 'too_small':
      return ['validation.too_small', { minimum: numberOrText(issue.minimum) }];
    case 'too_big':
      return ['validation.too_big', { maximum: numberOrText(issue.maximum) }];
    case 'invalid_format':
      return ['validation.invalid_format', { format: String(issue.format) }];
    case 'invalid_value':
      return ['validation.invalid_value', {}];
    default:
      return ['validation.invalid', {}];
  }
}

function numberOrText(value: unknown): number | string {
  return typeof value === 'number' ? value : String(value);
}

function problemError(
  path: readonly PropertyKey[],
  code: ValidationIssueCode,
  params: ErrorParams,
  language: Language,
): ProblemError {
  const item: ProblemError = {
    pointer: path
      .map((segment) => `/${String(segment).replaceAll('~', '~0').replaceAll('/', '~1')}`)
      .join(''),
    code,
    detail: validationIssueText(language, code, params),
  };
  if (Object.keys(params).length > 0) item.params = params;
  return item;
}

/** A domain error's field or record, with its text in the request's language. */
function domainErrorItem(item: DomainErrorItem, language: Language): ProblemError {
  const params = item.params ?? {};
  const detail = isValidationIssueCode(item.code)
    ? validationIssueText(language, item.code, params)
    : errorText(language, item.code, params).detail;
  const error: ProblemError = { code: item.code, detail };
  if (item.pointer !== undefined) error.pointer = item.pointer;
  if (Object.keys(params).length > 0) error.params = params;
  return error;
}

function valueAt(input: unknown, path: readonly PropertyKey[]): unknown {
  let current: unknown = input;
  for (const segment of path) {
    if (typeof current !== 'object' || current === null) return undefined;
    current = (current as Record<PropertyKey, unknown>)[segment];
  }
  return current;
}
