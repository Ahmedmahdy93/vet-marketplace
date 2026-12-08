import { Inject, Injectable } from '@nestjs/common';
import { Propagation, TransactionHost } from '@nestjs-cls/transactional';
import { setTimeout as sleep } from 'node:timers/promises';
import { classifyDatabaseError, sqlStateOf } from './database-errors.js';
import type { DatabaseTransactionHost } from './module-database.js';
import {
  DatabaseUnavailableError,
  type UnitOfWork,
  type UnitOfWorkOptions,
} from './unit-of-work.js';

export interface RetryPolicy {
  /** Reruns after the first failed run. The architecture doc says three. */
  readonly maxReruns: number;
  /** Rerun n waits a random time up to baseDelayMs × 2^(n-1), so racing requests spread out. */
  readonly baseDelayMs: number;
}

export const RETRY_POLICY = Symbol('RetryPolicy');

export const DEFAULT_RETRY_POLICY: RetryPolicy = { maxReruns: 3, baseDelayMs: 25 };

/** The UnitOfWork on @nestjs-cls/transactional: the transaction travels with the request context. */
@Injectable()
export class TransactionalUnitOfWork implements UnitOfWork {
  constructor(
    @Inject(TransactionHost) private readonly host: DatabaseTransactionHost,
    @Inject(RETRY_POLICY) private readonly policy: RetryPolicy,
  ) {}

  async run<T>(work: () => Promise<T>, options: UnitOfWorkOptions = {}): Promise<T> {
    const propagation =
      options.propagation === 'requires_new' ? Propagation.RequiresNew : Propagation.Required;
    if (propagation === Propagation.Required && this.host.isTransactionActive()) {
      if (options.propagation === 'nested') {
        // A savepoint: a failure undoes this work only, and the outer work decides what to do.
        return this.host.withTransaction(Propagation.Nested, work);
      }
      // Joins the open transaction. A failure aborts it, and the call that opened it reruns everything.
      return this.host.withTransaction(Propagation.Required, work);
    }
    const txOptions = options.isolation === undefined ? {} : { isolationLevel: options.isolation };
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.host.withTransaction(propagation, txOptions, work);
      } catch (error) {
        const kind = classifyDatabaseError(error);
        if (kind === 'other') throw error;
        if (kind === 'rerun' && attempt <= this.policy.maxReruns) {
          await sleep(Math.random() * this.policy.baseDelayMs * 2 ** (attempt - 1));
          continue;
        }
        throw new DatabaseUnavailableError(error, attempt, sqlStateOf(error));
      }
    }
  }
}
