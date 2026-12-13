import { DomainError } from '@vet/contracts';

export type TransactionIsolation = 'read committed' | 'repeatable read' | 'serializable';

export interface UnitOfWorkOptions {
  /**
   * `required` (the default) joins the transaction already open for this request or job, or opens
   * one. `requires_new` always opens its own: for a failure that must stay recorded when the outer
   * work rolls back, such as a failed sign-in or OTP attempt. `nested` runs inside the open
   * transaction as a savepoint: when the work throws, only its own changes are undone and the
   * outer work goes on, which is how a bulk import reports every bad row instead of the first;
   * without an open transaction it is the same as `required`.
   */
  readonly propagation?: 'required' | 'requires_new' | 'nested';
  /** For a transaction this call opens. PostgreSQL's default is `read committed`. */
  readonly isolation?: TransactionIsolation;
}

/**
 * Runs a use case as one PostgreSQL transaction, together with the outbox rows it writes. It commits
 * when the work returns and rolls back when the work throws. Calls into other modules inside the
 * work join the same transaction, so Checkout's writes in Cart and Checkout, Offers and Orders
 * commit or roll back together.
 *
 * A serialization failure (40001), deadlock (40P01) or lock timeout (55P03) reruns the work up to
 * three times with jitter; a statement timeout (57014) or a database that is down gives up at once.
 * Both end as 503 `common.service_unavailable` with Retry-After. The work must therefore be safe
 * to rerun: no provider is called inside it, and nothing outside the database changes before it
 * returns.
 *
 * The port is framework-free so application code can depend on it; DatabaseModule provides it
 * under UNIT_OF_WORK.
 */
export interface UnitOfWork {
  run<T>(work: () => Promise<T>, options?: UnitOfWorkOptions): Promise<T>;
}

export const UNIT_OF_WORK = Symbol('UnitOfWork');

/** What the 503 tells the client to wait, in seconds. */
export const RETRY_AFTER_SECONDS = 2;

/** 503 `common.service_unavailable`: the database lost a race too often, timed out or is down. */
export class DatabaseUnavailableError extends DomainError<'common.service_unavailable'> {
  constructor(
    /** The PostgreSQL or socket error behind it, for the log; it never reaches the client. */
    override readonly cause: unknown,
    /** How many times the work ran. */
    readonly attempts: number,
    /** The SQLSTATE of the last failure, when PostgreSQL answered at all. */
    readonly sqlState: string | undefined,
  ) {
    super('common.service_unavailable', { retryAfterSeconds: RETRY_AFTER_SECONDS });
  }
}
