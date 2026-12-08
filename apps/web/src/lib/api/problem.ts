import type { components } from './schema';

export type ProblemDetails = components['schemas']['ProblemDetails'];
export type ProblemError = components['schemas']['ProblemError'];

/**
 * What the UI gets for any failed call: the API's problem details when there are some, a bare
 * status mapped to a `http.<status>` code otherwise (a load balancer's 502, the WAF's 429), and
 * `web.network` / `web.timeout` when no answer came at all. `requestId` is the support code.
 */
export interface Problem {
  readonly status: number;
  readonly code: string;
  readonly title?: string;
  readonly detail?: string;
  readonly requestId?: string;
  readonly params?: Readonly<Record<string, string | number | boolean>>;
  readonly errors?: readonly ProblemError[];
}

export const NETWORK_CODE = 'web.network';
export const TIMEOUT_CODE = 'web.timeout';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const stringAt = (record: Record<string, unknown>, key: string): string | undefined =>
  typeof record[key] === 'string' ? record[key] : undefined;

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

/** Reads problem fields from any JSON error body; the response's own status and request id fill the gaps. */
export function problemFrom(response: Response, body: unknown): Problem {
  const record = isRecord(body) ? body : {};
  const problem: Mutable<Problem> = {
    status: response.status,
    code: stringAt(record, 'code') ?? `http.${String(response.status)}`,
  };
  const title = stringAt(record, 'title');
  if (title !== undefined) problem.title = title;
  const detail = stringAt(record, 'detail');
  if (detail !== undefined) problem.detail = detail;
  const requestId = stringAt(record, 'requestId') ?? response.headers.get('X-Request-Id');
  if (requestId !== null) problem.requestId = requestId;
  if (isRecord(record.params))
    problem.params = record.params as Record<string, string | number | boolean>;
  if (Array.isArray(record.errors)) problem.errors = record.errors as ProblemError[];
  return problem;
}

/** The request never got an answer: offline, DNS, or our own timeout. */
export function networkProblem(cause: unknown): Problem {
  const timedOut = cause instanceof DOMException && cause.name === 'TimeoutError';
  return { status: 0, code: timedOut ? TIMEOUT_CODE : NETWORK_CODE };
}

/** Thrown by `unwrap` so pages and actions handle one error type; `digest` surfaces the support code. */
export class ApiError extends Error {
  readonly problem: Problem;
  readonly digest: string | undefined;

  constructor(problem: Problem, options?: ErrorOptions) {
    super(problem.title ?? `${problem.code} (${String(problem.status)})`, options);
    this.name = 'ApiError';
    this.problem = problem;
    this.digest = problem.requestId;
  }
}

export const isApiError = (error: unknown): error is ApiError => error instanceof ApiError;

interface CallResult<T> {
  data?: T;
  error?: unknown;
  response: Response;
}

/** Turns an openapi-fetch result into data or an ApiError, network failures included. */
export async function unwrap<T>(call: Promise<CallResult<T>>): Promise<T> {
  let result: CallResult<T>;
  try {
    result = await call;
  } catch (error) {
    throw new ApiError(networkProblem(error), { cause: error });
  }
  if (result.data !== undefined) return result.data;
  if (result.response.ok) return result.data as T;
  throw new ApiError(problemFrom(result.response, result.error));
}

export type FallbackMessageKey =
  | 'network'
  | 'timeout'
  | 'unauthenticated'
  | 'forbidden'
  | 'notFound'
  | 'tooMany'
  | 'unavailable'
  | 'unknown';

/** The `errors.api.*` message to show when the problem brought no `detail` of its own. */
export function fallbackMessageKey(problem: Problem): FallbackMessageKey {
  if (problem.code === TIMEOUT_CODE) return 'timeout';
  if (problem.status === 0) return 'network';
  if (problem.status === 401) return 'unauthenticated';
  if (problem.status === 403) return 'forbidden';
  if (problem.status === 404) return 'notFound';
  if (problem.status === 429) return 'tooMany';
  if (problem.status >= 500) return 'unavailable';
  return 'unknown';
}
