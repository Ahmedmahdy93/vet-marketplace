import type { Selectable } from 'kysely';
import type { ModuleDatabase } from '../../../shared/database/module-database.js';
import {
  IMAGE_FETCH_STATUSES,
  type ImageFetch,
  type ImageFetchesRepository,
  type ImageFetchFilter,
  type ImageFetchOutcome,
  type ImageFetchStatus,
  type NewImageFetch,
} from '../application/ports.js';
import type { DB, ImageFetches } from './database.types.js';

function toStatus(value: string): ImageFetchStatus {
  return (IMAGE_FETCH_STATUSES as readonly string[]).includes(value)
    ? (value as ImageFetchStatus)
    : 'failed';
}

function toFetch(row: Selectable<ImageFetches>): ImageFetch {
  return {
    id: row.id,
    productId: row.productId,
    sourceUrl: row.sourceUrl,
    position: row.position,
    status: toStatus(row.status),
    storageKey: row.storageKey,
    failure: row.failure,
    requestedBy: row.requestedBy,
    createdAt: row.createdAt,
    finishedAt: row.finishedAt,
  };
}

export class KyselyImageFetchesRepository implements ImageFetchesRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async insert(fetches: readonly NewImageFetch[]): Promise<readonly ImageFetch[]> {
    if (fetches.length === 0) return [];
    const rows = await this.db.query
      .insertInto('imageFetches')
      .values(
        fetches.map((fetch) => ({
          productId: fetch.productId,
          sourceUrl: fetch.sourceUrl,
          position: fetch.position,
          requestedBy: fetch.requestedBy,
        })),
      )
      .returningAll()
      .execute();
    return rows.map(toFetch);
  }

  async find(ids: readonly string[]): Promise<readonly ImageFetch[]> {
    if (ids.length === 0) return [];
    const rows = await this.db.query
      .selectFrom('imageFetches')
      .selectAll()
      .where('id', 'in', [...ids])
      .orderBy('productId')
      .orderBy('position')
      .orderBy('id')
      .execute();
    return rows.map(toFetch);
  }

  async list(filter: ImageFetchFilter): Promise<readonly ImageFetch[]> {
    let query = this.db.query
      .selectFrom('imageFetches')
      .selectAll()
      .orderBy('id', 'desc')
      .limit(filter.limit + 1);
    if (filter.productId !== undefined) query = query.where('productId', '=', filter.productId);
    if (filter.status !== undefined) query = query.where('status', '=', filter.status);
    if (filter.cursor !== undefined) query = query.where('id', '<', filter.cursor);
    return (await query.execute()).map(toFetch);
  }

  async finish(id: string, outcome: ImageFetchOutcome, now: Date): Promise<boolean> {
    const result = await this.db.query
      .updateTable('imageFetches')
      .set(
        outcome.status === 'done'
          ? { status: 'done', storageKey: outcome.storageKey, finishedAt: now }
          : { status: 'failed', failure: outcome.failure.slice(0, 200), finishedAt: now },
      )
      .where('id', '=', id)
      .where('status', '=', 'queued')
      .executeTakeFirst();
    return Number(result.numUpdatedRows) === 1;
  }
}
