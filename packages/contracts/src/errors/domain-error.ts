import type { ErrorParams, NoParams } from './definition.js';
import type { ErrorCode, ParamsFor } from './index.js';

/** Params are required exactly when the code declares some. */
type ParamsArg<C extends ErrorCode> =
  NoParams extends ParamsFor<C> ? [params?: ParamsFor<C>] : [params: ParamsFor<C>];

/**
 * Thrown by domain and application code. Framework-free, so business rules stay testable and
 * a typo in a code fails the build. The API's ProblemDetailsFilter turns it into RFC 9457
 * problem details with the status from the catalog and messages in the request's language.
 *
 *   throw new DomainError('common.not_found');
 *   throw new DomainError('offers.insufficient_stock', { available: 12 });
 */
export class DomainError<C extends ErrorCode = ErrorCode> extends Error {
  override readonly name = 'DomainError';
  readonly code: C;
  readonly params: ErrorParams;

  constructor(code: C, ...args: ParamsArg<C>) {
    super(code);
    this.code = code;
    // The conditional tuple type is only for callers; at run time it is one optional object.
    const [params] = args as unknown as readonly [ErrorParams?];
    this.params = params ?? {};
  }
}
