/**
 * Error responses follow RFC 9457 "Problem Details for HTTP APIs".
 * Every error carries a stable machine code shaped `<module>.<reason>`,
 * so the web and the mobile apps can show the right Arabic or English text.
 */

/** The 15 backend modules, plus `common` for errors any module can raise. */
export const ERROR_SCOPES = [
  'common',
  'identity',
  'organizations',
  'sellers',
  'catalog',
  'offers',
  'search',
  'checkout',
  'orders',
  'payments',
  'quotes',
  'claims',
  'commission',
  'notifications',
  'platform',
  'analytics',
] as const;

export type ErrorScope = (typeof ERROR_SCOPES)[number];

/** For example `common.validation_failed` or `checkout.offer_unavailable`. */
export type ErrorCode = `${ErrorScope}.${string}`;

const ERROR_CODE_PATTERN = /^[a-z_]+\.[a-z][a-z0-9_]*$/;

export function isErrorCode(value: string): value is ErrorCode {
  if (!ERROR_CODE_PATTERN.test(value)) return false;
  const scope = value.slice(0, value.indexOf('.'));
  return (ERROR_SCOPES as readonly string[]).includes(scope);
}

export interface ProblemDetails {
  /** A URI that names the error type; we use `about:blank` until error pages exist. */
  type: string;
  /** Short English summary for developers. Users see text looked up from `code`. */
  title: string;
  status: number;
  code: ErrorCode;
  detail?: string;
  /** The request id, so support can trace any failure. */
  instance?: string;
}

export function problem(
  status: number,
  code: ErrorCode,
  title: string,
  extra: Pick<ProblemDetails, 'detail' | 'instance'> = {},
): ProblemDetails {
  return { type: 'about:blank', title, status, code, ...extra };
}
