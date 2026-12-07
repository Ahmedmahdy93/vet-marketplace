import type { ErrorCode, ErrorParams, ValidationIssueCode } from './errors/index.js';

/**
 * Error responses follow RFC 9457 "Problem Details for HTTP APIs", sent as
 * `application/problem+json`. Clients show `detail` and branch on `code`, never on text.
 */

/** `type` is `<PROBLEM_TYPE_BASE><code>`; relative until the API domain is chosen. */
export const PROBLEM_TYPE_BASE = '/problems/';

/** A JSON body field that failed, or a stored record that the problem is about. */
export interface ProblemError {
  /** JSON pointer to the request field, such as `/lines/0/quantity`. */
  pointer?: string;
  /** A validation reason or an error code. */
  code: ValidationIssueCode | ErrorCode;
  /** In the request's language. */
  detail: string;
  /** Ids and numbers the message mentions; never personal data, because they are logged. */
  params?: ErrorParams;
  /** Record ids such as `lineId` or `offerId`. */
  [recordId: string]: unknown;
}

export interface ProblemDetails {
  type: string;
  /** Short summary in the request's language. */
  title: string;
  status: number;
  /** What happened and what to do, in the request's language. */
  detail: string;
  /** Stable `<module>.<reason>`; the same value as the end of `type`. */
  code: ErrorCode;
  /** Matches the `X-Request-Id` header; the support code. */
  requestId: string;
  /** Typed values the messages mention. */
  params?: ErrorParams;
  /** One entry per invalid field or affected record. */
  errors?: ProblemError[];
}

/** The pattern every problem's `code` and each `errors[].code` follow. */
export const ERROR_CODE_PATTERN = /^[a-z_]+\.[a-z][a-z0-9_]*$/;
