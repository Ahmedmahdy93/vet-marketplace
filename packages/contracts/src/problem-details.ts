import { z } from 'zod';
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

const paramValue = z.union([z.string(), z.number(), z.boolean()]);

/**
 * The shapes above, for the OpenAPI document and for clients that parse problems. `code` is a
 * plain pattern, not the list of codes, so older apps keep accepting new codes and still show
 * `detail`. Objects are loose: a release may add fields, and `errors[]` carries record ids.
 */
export const ProblemErrorSchema = z
  .looseObject({
    pointer: z
      .string()
      .optional()
      .meta({ description: 'JSON pointer to the request field, such as /lines/0/quantity.' }),
    code: z
      .string()
      .regex(ERROR_CODE_PATTERN)
      .meta({ description: 'A validation reason (validation.<reason>) or an error code.' }),
    detail: z.string().meta({ description: "In the request's language." }),
    params: z
      .record(z.string(), paramValue)
      .optional()
      .meta({ description: 'Ids and numbers the message mentions; never personal data.' }),
  })
  .meta({
    id: 'ProblemError',
    description:
      'One invalid request field, or one stored record the problem is about. Other keys are record ids such as lineId.',
  });

export const ProblemDetailsSchema = z
  .looseObject({
    type: z.string().meta({ description: 'A URI reference for the code: /problems/<code>.' }),
    title: z.string().meta({ description: "Short summary in the request's language." }),
    status: z.int().min(400).max(599),
    detail: z
      .string()
      .meta({ description: "What happened and what to do, in the request's language." }),
    code: z.string().regex(ERROR_CODE_PATTERN).meta({
      description:
        'Stable <module>.<reason> code to branch on; new codes appear without an API version change.',
    }),
    requestId: z
      .string()
      .meta({ description: 'Matches the X-Request-Id response header: the support code.' }),
    params: z
      .record(z.string(), paramValue)
      .optional()
      .meta({ description: 'Typed values the messages mention; never personal data.' }),
    errors: z
      .array(ProblemErrorSchema)
      .optional()
      .meta({ description: 'One entry per invalid field or affected record.' }),
  })
  .meta({
    id: 'ProblemDetails',
    description:
      'RFC 9457 problem details, sent as application/problem+json for every error. Show detail, branch on code.',
  });
