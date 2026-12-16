import { sql } from 'kysely';
import type { ModuleDatabase } from '../../../shared/database/module-database.js';
import type {
  DuplicateFilter,
  DuplicatePage,
  DuplicatePair,
  DuplicatesRepository,
  SimilarProduct,
} from '../application/ports.js';
import { MIN_NAME_SIMILARITY, orderedPair, scorePair } from '../domain/duplicates.js';
import type { DB } from './database.types.js';

/** Raw rows come back through the camel-case plugin, so the columns are aliased to match. */
interface PairRow {
  readonly productId: string;
  readonly otherId: string;
  readonly nameSimilarity: number;
  readonly sameName: boolean;
  readonly sameBrand: boolean;
  readonly samePack: boolean;
  readonly sameCategory: boolean;
}

interface SimilarRow {
  readonly productId: string;
  readonly languageCode: string;
  readonly name: string;
  readonly similarity: number;
}

/**
 * The duplicate finder's queries. Names are compared with pg_trgm inside one language, through
 * the trigram index on `lower(name)` (the `%` operator keeps the index in play; the exact
 * similarity is checked on what it returns). Scoring and paging happen in the use case's terms
 * (`domain/duplicates.ts`), on the candidate pairs the database found.
 */
export class KyselyDuplicatesRepository implements DuplicatesRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async findPairs(filter: DuplicateFilter): Promise<DuplicatePage> {
    const scope =
      filter.productId === undefined
        ? sql``
        : sql`WHERE a.id = ${filter.productId}::uuid OR b.id = ${filter.productId}::uuid`;
    const { rows } = await sql<PairRow>`
      WITH live AS (
        SELECT p.id, p.brand_id, p.category_id, p.pack_quantity, p.pack_unit_code,
          t.language_code, lower(t.name) AS name
        FROM catalog.products p
        JOIN catalog.product_translations t ON t.product_id = p.id
        WHERE p.deleted_at IS NULL
      ),
      matches AS (
        SELECT a.id AS product_id, b.id AS other_id,
          max(similarity(a.name, b.name))::float8 AS name_similarity,
          bool_or(a.name = b.name) AS same_name,
          bool_or(a.brand_id IS NOT NULL AND a.brand_id = b.brand_id) AS same_brand,
          bool_or(
            a.pack_quantity IS NOT NULL AND a.pack_quantity = b.pack_quantity
            AND a.pack_unit_code = b.pack_unit_code
          ) AS same_pack,
          bool_or(a.category_id = b.category_id) AS same_category
        FROM live a
        JOIN live b ON b.language_code = a.language_code AND a.id < b.id AND a.name % b.name
        ${scope}
        GROUP BY a.id, b.id
      )
      SELECT m.product_id AS "productId", m.other_id AS "otherId",
        m.name_similarity AS "nameSimilarity", m.same_name AS "sameName",
        m.same_brand AS "sameBrand", m.same_pack AS "samePack", m.same_category AS "sameCategory"
      FROM matches m
      WHERE (m.same_name OR m.name_similarity >= ${MIN_NAME_SIMILARITY})
        AND NOT EXISTS (
          SELECT 1 FROM catalog.duplicate_dismissals d
          WHERE d.product_id = m.product_id AND d.other_id = m.other_id
        )
    `.execute(this.db.query);
    const scored = rows
      .map((row) => {
        const pair: DuplicatePair = {
          productId: row.productId,
          otherId: row.otherId,
          nameSimilarity: row.nameSimilarity,
          sameName: row.sameName,
          sameBrand: row.sameBrand,
          samePack: row.samePack,
          sameCategory: row.sameCategory,
        };
        return { pair, score: scorePair(pair).score };
      })
      .filter((entry) => entry.score >= filter.minScore)
      .sort(
        (a, b) =>
          b.score - a.score ||
          a.pair.productId.localeCompare(b.pair.productId) ||
          a.pair.otherId.localeCompare(b.pair.otherId),
      );
    return {
      pairs: scored.slice(filter.offset, filter.offset + filter.limit).map((entry) => entry.pair),
      total: scored.length,
    };
  }

  async findSimilarNames(
    languageCode: string,
    name: string,
    minSimilarity: number,
    limit: number,
  ): Promise<readonly SimilarProduct[]> {
    const needle = name.trim().toLowerCase();
    if (needle === '') return [];
    const { rows } = await sql<SimilarRow>`
      SELECT p.id AS "productId", t.language_code AS "languageCode", t.name,
        similarity(lower(t.name), ${needle})::float8 AS similarity
      FROM catalog.product_translations t
      JOIN catalog.products p ON p.id = t.product_id
      WHERE p.deleted_at IS NULL
        AND t.language_code = ${languageCode}
        AND lower(t.name) % ${needle}
        AND similarity(lower(t.name), ${needle}) >= ${minSimilarity}
      ORDER BY similarity DESC, p.id
      LIMIT ${limit}
    `.execute(this.db.query);
    return rows.map((row) => ({
      productId: row.productId,
      languageCode: row.languageCode,
      name: row.name,
      similarity: row.similarity,
    }));
  }

  async dismiss(
    productId: string,
    otherId: string,
    dismissedBy: string,
  ): Promise<{ readonly id: string; readonly created: boolean }> {
    const [first, second] = orderedPair(productId, otherId);
    const inserted = await this.db.query
      .insertInto('duplicateDismissals')
      .values({ productId: first, otherId: second, dismissedBy })
      .onConflict((oc) => oc.columns(['productId', 'otherId']).doNothing())
      .returning('id')
      .executeTakeFirst();
    if (inserted !== undefined) return { id: inserted.id, created: true };
    const existing = await this.db.query
      .selectFrom('duplicateDismissals')
      .select('id')
      .where('productId', '=', first)
      .where('otherId', '=', second)
      .executeTakeFirstOrThrow();
    return { id: existing.id, created: false };
  }

  async restore(productId: string, otherId: string): Promise<string | undefined> {
    const [first, second] = orderedPair(productId, otherId);
    const deleted = await this.db.query
      .deleteFrom('duplicateDismissals')
      .where('productId', '=', first)
      .where('otherId', '=', second)
      .returning('id')
      .executeTakeFirst();
    return deleted?.id;
  }
}
