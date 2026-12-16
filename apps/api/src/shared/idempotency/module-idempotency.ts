import { DomainError } from '@vet/contracts';
import { sql } from 'kysely';
import type { ModuleDatabase } from '../database/module-database.js';
import type { UnitOfWork } from '../database/unit-of-work.js';
import type { IdempotencyTables } from './idempotency-tables.js';
import { requestHash } from './request-hash.js';

/** How long a saved response answers a repeated key; the daily cleanup deletes older rows. */
export const IDEMPOTENCY_KEY_LIFETIME_MS = 24 * 60 * 60 * 1000;

/** A client retry asks again after a second while the first request holds the key. */
const RETRY_AFTER_SECONDS = 1;

export interface IdempotentRequest {
  /** Whose keys these are: the signed-in user. */
  readonly caller: string;
  /** The keyed operation, such as `checkout`; keys are unique per caller and operation. */
  readonly operation: string;
  /** The Idempotency-Key header. */
  readonly key: string;
  /** What makes the request what it is (path ids and the parsed body); a repeat must hash the same. */
  readonly request: unknown;
}

export interface IdempotentResponse<T> {
  /** 2xx: only successes are saved. */
  readonly status: number;
  /** Plain JSON, the same in every language, since a replay may come in another. */
  readonly body: T;
}

export interface IdempotentResult<T> extends IdempotentResponse<T> {
  /** True when the response is the saved answer to an earlier request with the key. */
  readonly replayed: boolean;
}

/**
 * Keyed operations (architecture doc, "Idempotency"). `run` opens the unit of work and takes a
 * transaction-scoped advisory lock on the module, caller, operation and key: another request
 * holding it gets 409 `common.idempotency_key_in_use` with Retry-After. A saved key with the same
 * request hash replays the saved response, another request gets 422
 * `common.idempotency_key_reused`. A new key runs `work` and saves its response in the same
 * transaction, so a failed attempt saves nothing and the client may retry with the key.
 * `IdempotencyModule.forModule('<schema>')` provides one per module.
 */
export class ModuleIdempotency {
  constructor(
    private readonly db: ModuleDatabase<IdempotencyTables>,
    private readonly uow: UnitOfWork,
  ) {}

  run<T>(
    request: IdempotentRequest,
    work: () => Promise<IdempotentResponse<T>>,
  ): Promise<IdempotentResult<T>> {
    const hash = requestHash(request.request);
    return this.uow.run(async () => {
      await this.lock(request);
      const saved = await this.db.query
        .selectFrom('idempotencyKeys')
        .select(['requestHash', 'responseStatus', 'responseBody'])
        .where('caller', '=', request.caller)
        .where('operation', '=', request.operation)
        .where('idempotencyKey', '=', request.key)
        .executeTakeFirst();
      if (saved !== undefined) {
        if (saved.requestHash !== hash) throw new DomainError('common.idempotency_key_reused');
        return { status: saved.responseStatus, body: saved.responseBody as T, replayed: true };
      }
      const response = await work();
      if (response.status < 200 || response.status > 299) {
        throw new Error(`Only a success is saved for a key, not ${String(response.status)}`);
      }
      await this.db.query
        .insertInto('idempotencyKeys')
        .values({
          caller: request.caller,
          operation: request.operation,
          idempotencyKey: request.key,
          requestHash: hash,
          responseStatus: response.status,
          responseBody: JSON.stringify(response.body),
        })
        .execute();
      return { ...response, replayed: false };
    });
  }

  /** Held until the transaction ends; never waits, so a duplicate request answers at once. */
  private async lock(request: IdempotentRequest): Promise<void> {
    const name = [this.db.schema, request.caller, request.operation, request.key].join(':');
    const { rows } = await sql<{
      locked: boolean;
    }>`select pg_try_advisory_xact_lock(hashtextextended(${name}, 0)) as locked`.execute(
      this.db.query,
    );
    if (rows[0]?.locked !== true) {
      throw new DomainError('common.idempotency_key_in_use', {
        retryAfterSeconds: RETRY_AFTER_SECONDS,
      });
    }
  }
}
