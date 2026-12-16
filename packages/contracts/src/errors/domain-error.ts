import type { ErrorParams, NoParams } from './definition.js';
import type { ErrorCode, ParamsFor } from './index.js';
import type { ValidationIssueCode } from './validation.js';

/**
 * One request field or stored record a domain error is about, as `errors[]` of the problem
 * details will show it; the API fills in `detail` in the request's language.
 */
export interface DomainErrorItem {
  /** JSON pointer to the request field, such as `/translations/en/description`. */
  readonly pointer?: string;
  readonly code: ValidationIssueCode | ErrorCode;
  readonly params?: ErrorParams;
  /** Ids of the stored records the item is about, such as `{ lineId }`; each becomes a key of the entry. */
  readonly records?: Readonly<Record<string, string>>;
}

/** Params are required exactly when the code declares some; `errors` may follow them. */
type ParamsArg<C extends ErrorCode> =
  NoParams extends ParamsFor<C>
    ? [params?: ParamsFor<C>, errors?: readonly DomainErrorItem[]]
    : [params: ParamsFor<C>, errors?: readonly DomainErrorItem[]];

/**
 * Thrown by domain and application code. Framework-free, so business rules stay testable and
 * a typo in a code fails the build. The API's ProblemDetailsFilter turns it into RFC 9457
 * problem details with the status from the catalog and messages in the request's language.
 *
 *   throw new DomainError('common.not_found');
 *   throw new DomainError('offers.insufficient_stock', { available: 12 });
 *   throw new DomainError('catalog.publish_incomplete', { count: 1 }, [{ pointer: '/packQuantity', code: 'validation.required' }]);
 */
export class DomainError<C extends ErrorCode = ErrorCode> extends Error {
  override readonly name = 'DomainError';
  readonly code: C;
  readonly params: ErrorParams;
  /** The fields or records the problem is about; empty for most errors. */
  readonly errors: readonly DomainErrorItem[];

  constructor(code: C, ...args: ParamsArg<C>) {
    super(code);
    this.code = code;
    // The conditional tuple type is only for callers; at run time it is one optional object and one optional list.
    const [params, errors] = args as unknown as readonly [
      ErrorParams | undefined,
      readonly DomainErrorItem[] | undefined,
    ];
    this.params = params ?? {};
    this.errors = errors ?? [];
  }
}
