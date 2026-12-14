import { DomainError } from '@vet/contracts';
import { Money } from '@vet/money';
import { type RawBuilder, sql } from 'kysely';
import { DatabaseQueryError } from '../../../shared/database/index.js';
import type { ModuleDatabase } from '../../../shared/database/module-database.js';
import type {
  ApplyMode,
  DocumentsRepository,
  DocumentText,
  FacetCount,
  FacetName,
  LexiconRepository,
  LexiconWord,
  OfferCopiesRepository,
  ProductCopiesRepository,
  SearchHit,
  SearchPage,
  SearchParams,
  SearchRepository,
  SynonymGroup,
  TermCopiesRepository,
} from '../application/ports.js';
import {
  isTermKind,
  type OfferCopy,
  type ProductCopy,
  type ProductStatus,
  PRODUCT_STATUSES,
  type TermCopy,
  type TermKind,
} from '../domain/copies.js';
import type { DocumentFields } from '../domain/document.js';
import { FUZZY_THRESHOLD } from '../domain/query.js';
import type { DB } from './database.types.js';

function sequenceOperator(mode: ApplyMode): '<' | '<=' {
  return mode === 'newer' ? '<' : '<=';
}

function toProductStatus(value: string): ProductStatus {
  if (!(PRODUCT_STATUSES as readonly string[]).includes(value)) {
    throw new Error(`Unknown product status ${value}`);
  }
  return value as ProductStatus;
}

function toTermKind(value: string): TermKind {
  if (!isTermKind(value)) throw new Error(`Unknown term kind ${value}`);
  return value;
}

export class KyselyTermCopiesRepository implements TermCopiesRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async apply(copy: TermCopy, mode: ApplyMode): Promise<boolean> {
    const values = {
      kind: copy.kind,
      code: copy.code,
      parentId: copy.parentId,
      position: copy.position,
      deleted: copy.deleted,
      sequenceNumber: String(copy.sequenceNumber),
      updatedAt: new Date(),
    };
    const written = await this.db.query
      .insertInto('terms')
      .values({ termId: copy.termId, ...values })
      .onConflict((oc) =>
        oc
          .column('termId')
          .doUpdateSet(values)
          .where('terms.sequenceNumber', sequenceOperator(mode), String(copy.sequenceNumber)),
      )
      .returning('termId')
      .executeTakeFirst();
    if (written === undefined) return false;
    await this.db.query.deleteFrom('termTranslations').where('termId', '=', copy.termId).execute();
    if (copy.translations.length > 0) {
      await this.db.query
        .insertInto('termTranslations')
        .values(
          copy.translations.map((text) => ({
            termId: copy.termId,
            languageCode: text.languageCode,
            name: text.name,
            slug: text.slug,
          })),
        )
        .execute();
    }
    return true;
  }

  async find(ids: readonly string[]): Promise<readonly TermCopy[]> {
    if (ids.length === 0) return [];
    return this.assemble(
      await this.db.query.selectFrom('terms').selectAll().where('termId', 'in', ids).execute(),
    );
  }

  async findByCodes(kind: TermKind, codes: readonly string[]): Promise<readonly TermCopy[]> {
    if (codes.length === 0) return [];
    return this.assemble(
      await this.db.query
        .selectFrom('terms')
        .selectAll()
        .where('kind', '=', kind)
        .where('code', 'in', codes)
        .execute(),
    );
  }

  async childCategoryIds(categoryId: string): Promise<readonly string[]> {
    const rows = await this.db.query
      .selectFrom('terms')
      .select('termId')
      .where('kind', '=', 'category')
      .where('parentId', '=', categoryId)
      .where('deleted', '=', false)
      .execute();
    return rows.map((row) => row.termId);
  }

  async all(): Promise<readonly TermCopy[]> {
    return this.assemble(await this.db.query.selectFrom('terms').selectAll().execute());
  }

  private async assemble(
    rows: readonly {
      termId: string;
      kind: string;
      code: string | null;
      parentId: string | null;
      position: number | null;
      deleted: boolean;
      sequenceNumber: string | number | bigint;
    }[],
  ): Promise<TermCopy[]> {
    if (rows.length === 0) return [];
    const translations = await this.db.query
      .selectFrom('termTranslations')
      .select(['termId', 'languageCode', 'name', 'slug'])
      .where(
        'termId',
        'in',
        rows.map((row) => row.termId),
      )
      .orderBy('languageCode')
      .execute();
    const byTerm = new Map<string, TermCopy['translations'][number][]>();
    for (const row of translations) {
      const list = byTerm.get(row.termId) ?? [];
      list.push({ languageCode: row.languageCode, name: row.name, slug: row.slug });
      byTerm.set(row.termId, list);
    }
    return rows.map((row) => ({
      termId: row.termId,
      kind: toTermKind(row.kind),
      code: row.code,
      parentId: row.parentId,
      position: row.position,
      deleted: row.deleted,
      sequenceNumber: Number(row.sequenceNumber),
      translations: byTerm.get(row.termId) ?? [],
    }));
  }
}

export class KyselyProductCopiesRepository implements ProductCopiesRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async apply(copy: ProductCopy, mode: ApplyMode): Promise<boolean> {
    const values = {
      status: copy.status,
      deleted: copy.deleted,
      categoryId: copy.categoryId,
      brandId: copy.brandId,
      manufacturerId: copy.manufacturerId,
      barcode: copy.barcode,
      packQuantity: copy.packQuantity,
      packUnitCode: copy.packUnitCode,
      dispensingClass: copy.dispensingClass,
      storageClass: copy.storageClass,
      imageKey: copy.imageKey,
      publishedAt: copy.publishedAt,
      sequenceNumber: String(copy.sequenceNumber),
      updatedAt: new Date(),
    };
    const written = await this.db.query
      .insertInto('products')
      .values({ productId: copy.productId, ...values })
      .onConflict((oc) =>
        oc
          .column('productId')
          .doUpdateSet(values)
          .where('products.sequenceNumber', sequenceOperator(mode), String(copy.sequenceNumber)),
      )
      .returning('productId')
      .executeTakeFirst();
    if (written === undefined) return false;
    const id = copy.productId;
    await this.db.query.deleteFrom('productTranslations').where('productId', '=', id).execute();
    await this.db.query.deleteFrom('productSpecies').where('productId', '=', id).execute();
    await this.db.query.deleteFrom('productIngredients').where('productId', '=', id).execute();
    if (copy.translations.length > 0) {
      await this.db.query
        .insertInto('productTranslations')
        .values(
          copy.translations.map((text) => ({
            productId: id,
            languageCode: text.languageCode,
            name: text.name,
            slug: text.slug,
            description: text.description,
          })),
        )
        .execute();
    }
    if (copy.speciesCodes.length > 0) {
      await this.db.query
        .insertInto('productSpecies')
        .values(copy.speciesCodes.map((speciesCode) => ({ productId: id, speciesCode })))
        .execute();
    }
    if (copy.ingredientIds.length > 0) {
      await this.db.query
        .insertInto('productIngredients')
        .values(
          copy.ingredientIds.map((ingredientId, position) => ({
            productId: id,
            ingredientId,
            position,
          })),
        )
        .execute();
    }
    return true;
  }

  async find(ids: readonly string[]): Promise<readonly ProductCopy[]> {
    if (ids.length === 0) return [];
    const [rows, translations, species, ingredients] = await Promise.all([
      this.db.query.selectFrom('products').selectAll().where('productId', 'in', ids).execute(),
      this.db.query
        .selectFrom('productTranslations')
        .selectAll()
        .where('productId', 'in', ids)
        .orderBy('languageCode')
        .execute(),
      this.db.query
        .selectFrom('productSpecies')
        .selectAll()
        .where('productId', 'in', ids)
        .orderBy('speciesCode')
        .execute(),
      this.db.query
        .selectFrom('productIngredients')
        .selectAll()
        .where('productId', 'in', ids)
        .orderBy('position')
        .execute(),
    ]);
    const group = <T extends { productId: string }>(items: readonly T[]): Map<string, T[]> => {
      const map = new Map<string, T[]>();
      for (const item of items) {
        const list = map.get(item.productId) ?? [];
        list.push(item);
        map.set(item.productId, list);
      }
      return map;
    };
    const texts = group(translations);
    const codes = group(species);
    const parts = group(ingredients);
    return rows.map((row) => ({
      productId: row.productId,
      status: toProductStatus(row.status),
      deleted: row.deleted,
      categoryId: row.categoryId,
      brandId: row.brandId,
      manufacturerId: row.manufacturerId,
      barcode: row.barcode,
      packQuantity: row.packQuantity,
      packUnitCode: row.packUnitCode,
      dispensingClass: row.dispensingClass,
      storageClass: row.storageClass,
      imageKey: row.imageKey,
      publishedAt: row.publishedAt,
      sequenceNumber: Number(row.sequenceNumber),
      translations: (texts.get(row.productId) ?? []).map((text) => ({
        languageCode: text.languageCode,
        name: text.name,
        slug: text.slug,
        description: text.description,
      })),
      speciesCodes: (codes.get(row.productId) ?? []).map((item) => item.speciesCode),
      ingredientIds: (parts.get(row.productId) ?? []).map((item) => item.ingredientId),
    }));
  }

  async idsNamingTerm(term: TermCopy): Promise<readonly string[]> {
    let query = this.db.query
      .selectFrom('products')
      .select('productId')
      .where('status', '=', 'published')
      .where('deleted', '=', false);
    switch (term.kind) {
      case 'category':
        query = query.where((eb) =>
          eb.or([
            eb('categoryId', '=', term.termId),
            eb(
              'categoryId',
              'in',
              eb.selectFrom('terms').select('termId').where('parentId', '=', term.termId),
            ),
          ]),
        );
        break;
      case 'brand':
        query = query.where('brandId', '=', term.termId);
        break;
      case 'manufacturer':
        query = query.where('manufacturerId', '=', term.termId);
        break;
      case 'species':
        if (term.code === null) return [];
        query = query.where((eb) =>
          eb.exists(
            eb
              .selectFrom('productSpecies')
              .select('productSpecies.productId')
              .whereRef('productSpecies.productId', '=', 'products.productId')
              .where('productSpecies.speciesCode', '=', term.code),
          ),
        );
        break;
      case 'active_ingredient':
        query = query.where((eb) =>
          eb.exists(
            eb
              .selectFrom('productIngredients')
              .select('productIngredients.productId')
              .whereRef('productIngredients.productId', '=', 'products.productId')
              .where('productIngredients.ingredientId', '=', term.termId),
          ),
        );
        break;
      case 'pack_unit':
        if (term.code === null) return [];
        query = query.where('packUnitCode', '=', term.code);
        break;
    }
    return (await query.execute()).map((row) => row.productId);
  }

  async allIds(): Promise<readonly string[]> {
    const rows = await this.db.query
      .selectFrom('products')
      .select('productId')
      .orderBy('productId')
      .execute();
    return rows.map((row) => row.productId);
  }
}

export class KyselyOfferCopiesRepository implements OfferCopiesRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async apply(copy: OfferCopy, mode: ApplyMode): Promise<boolean> {
    const values = {
      productId: copy.productId,
      sellable: copy.sellable,
      inStock: copy.inStock,
      unitPrice: copy.unitPrice.toJSON(),
      sellerScore: copy.sellerScore,
      sequenceNumber: String(copy.sequenceNumber),
      updatedAt: new Date(),
    };
    const written = await this.db.query
      .insertInto('offers')
      .values({ offerId: copy.offerId, ...values })
      .onConflict((oc) =>
        oc
          .column('offerId')
          .doUpdateSet(values)
          .where('offers.sequenceNumber', sequenceOperator(mode), String(copy.sequenceNumber)),
      )
      .returning('offerId')
      .executeTakeFirst();
    if (written === undefined) return false;
    await this.db.query.deleteFrom('offerRegions').where('offerId', '=', copy.offerId).execute();
    if (copy.regionCodes.length > 0) {
      await this.db.query
        .insertInto('offerRegions')
        .values(copy.regionCodes.map((regionCode) => ({ offerId: copy.offerId, regionCode })))
        .execute();
    }
    return true;
  }
}

export class KyselyDocumentsRepository implements DocumentsRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async replace(productId: string, documents: readonly DocumentFields[]): Promise<void> {
    await this.db.query.deleteFrom('documents').where('productId', '=', productId).execute();
    if (documents.length === 0) return;
    await this.db.query
      .insertInto('documents')
      .values(
        documents.map((document) => ({
          productId: document.productId,
          languageCode: document.languageCode,
          name: document.name,
          slug: document.slug,
          description: document.description,
          brandName: document.brandName,
          manufacturerName: document.manufacturerName,
          categoryNames: document.categoryNames,
          speciesNames: document.speciesNames,
          ingredientNames: document.ingredientNames,
          packText: document.packText,
          barcode: document.barcode,
          publishedAt: document.publishedAt,
        })),
      )
      .execute();
  }
}

interface HitRow {
  readonly productId: string;
  readonly score: number;
  readonly offerCount: number;
  readonly fromPrice: string | null;
  readonly inStock: boolean;
  readonly total: number;
}

interface FacetRow {
  readonly facet: string;
  readonly key: string;
  readonly count: number;
}

/** The most entries of one facet a response carries. */
const FACET_LIMIT = 50;

export class KyselySearchRepository implements SearchRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async normalize(text: string): Promise<string> {
    const result = await sql<{
      stems: string;
    }>`SELECT search.normalize_text(${text}) AS stems`.execute(this.db.query);
    return result.rows[0]?.stems ?? '';
  }

  async search(params: SearchParams): Promise<SearchPage> {
    const result = await sql<HitRow>`
      WITH ${this.filtered(params)}
      SELECT f.product_id AS "productId", f.score::float8 AS score, f.offer_count AS "offerCount",
             f.from_price::text AS "fromPrice", f.in_stock AS "inStock", count(*) OVER ()::int AS total
      FROM filtered f
      ORDER BY ${this.orderBy(params)}
      LIMIT ${params.limit} OFFSET ${params.offset}
    `.execute(this.db.query);
    const hits: SearchHit[] = result.rows.map((row) => ({
      productId: row.productId,
      score: row.score,
      offerCount: row.offerCount,
      fromPrice: row.fromPrice === null ? null : Money.of(row.fromPrice),
      inStock: row.inStock,
    }));
    return { hits, total: result.rows[0]?.total ?? 0 };
  }

  async facets(params: SearchParams): Promise<readonly FacetCount[]> {
    const result = await sql<FacetRow>`
      WITH ${this.filtered(params)}
      SELECT * FROM (
        SELECT 'category' AS facet, f.category_id::text AS key, count(*)::int AS count
        FROM filtered f GROUP BY f.category_id ORDER BY count DESC, key LIMIT ${FACET_LIMIT}
      ) categories
      UNION ALL
      SELECT * FROM (
        SELECT 'brand' AS facet, f.brand_id::text AS key, count(*)::int AS count
        FROM filtered f WHERE f.brand_id IS NOT NULL GROUP BY f.brand_id ORDER BY count DESC, key LIMIT ${FACET_LIMIT}
      ) brands
      UNION ALL
      SELECT * FROM (
        SELECT 'species' AS facet, s.species_code AS key, count(*)::int AS count
        FROM filtered f JOIN search.product_species s ON s.product_id = f.product_id
        GROUP BY s.species_code ORDER BY count DESC, key LIMIT ${FACET_LIMIT}
      ) species
    `.execute(this.db.query);
    return result.rows.map((row) => ({
      facet: row.facet as FacetName,
      key: row.key,
      count: row.count,
    }));
  }

  async documentsOf(productIds: readonly string[]): Promise<readonly DocumentText[]> {
    if (productIds.length === 0) return [];
    return this.db.query
      .selectFrom('documents')
      .select(['productId', 'languageCode', 'name', 'slug'])
      .where('productId', 'in', productIds)
      .execute();
  }

  /** The `matched` and `filtered` CTEs: the products that match the text (if any) and the filters, with their offers in the governorate. */
  private filtered(params: SearchParams): RawBuilder<unknown> {
    const text = params.text;
    const conditions: RawBuilder<unknown>[] = [sql`p.status = 'published' AND NOT p.deleted`];
    if (params.categoryIds !== null) {
      conditions.push(sql`p.category_id = ANY(${params.categoryIds}::uuid[])`);
    }
    if (params.brandId !== null) conditions.push(sql`p.brand_id = ${params.brandId}::uuid`);
    if (params.manufacturerId !== null) {
      conditions.push(sql`p.manufacturer_id = ${params.manufacturerId}::uuid`);
    }
    if (params.speciesCode !== null) {
      conditions.push(
        sql`EXISTS (SELECT 1 FROM search.product_species s WHERE s.product_id = p.product_id AND s.species_code = ${params.speciesCode})`,
      );
    }
    if (params.availableOnly) conditions.push(sql`o.offer_count > 0`);
    if (params.minPrice !== null) {
      conditions.push(sql`o.from_price >= ${params.minPrice.toJSON()}::numeric`);
    }
    if (params.maxPrice !== null) {
      conditions.push(sql`o.from_price <= ${params.maxPrice.toJSON()}::numeric`);
    }
    const inRegion =
      params.regionCode === null
        ? sql``
        : sql`AND EXISTS (SELECT 1 FROM search.offer_regions r WHERE r.offer_id = so.offer_id AND r.region_code = ${params.regionCode})`;
    return sql`
      ${text === null ? sql`` : sql`${this.matched(text)},`}
      filtered AS (
        SELECT p.product_id, ${text === null ? sql`0::float8` : sql`m.score`} AS score,
               p.published_at, p.category_id, p.brand_id, o.offer_count, o.from_price, o.in_stock
        FROM search.products p
        ${text === null ? sql`` : sql`JOIN matched m ON m.product_id = p.product_id`}
        CROSS JOIN LATERAL (
          SELECT count(*)::int AS offer_count, min(so.unit_price) AS from_price,
                 coalesce(bool_or(so.in_stock), false) AS in_stock
          FROM search.offers so
          WHERE so.product_id = p.product_id AND so.sellable ${inRegion}
        ) o
        WHERE ${sql.join(conditions, sql` AND `)}
      )`;
  }

  /** The products whose documents match the text, with the best score over their languages. */
  private matched(text: NonNullable<SearchParams['text']>): RawBuilder<unknown> {
    const score = sql`
      CASE WHEN q.barcode IS NOT NULL AND d.barcode = q.barcode THEN 10 ELSE 0 END
      + CASE WHEN d.language_code = 'en'
          THEN CASE WHEN q.en IS NOT NULL AND d.vector @@ q.en THEN ts_rank_cd(d.vector, q.en, 32) + 0.5 ELSE 0 END
          ELSE CASE WHEN q.ar IS NOT NULL AND d.vector @@ q.ar THEN ts_rank_cd(d.vector, q.ar, 32) + 0.5 ELSE 0 END
        END
      + CASE WHEN f.all_words THEN f.similarity * 0.5 ELSE 0 END`;
    return sql`
      matched AS (
        SELECT d.product_id, max(${score})::float8 AS score
        FROM search.documents d
        CROSS JOIN (
          SELECT CASE WHEN ${text.tsquery}::text IS NULL THEN NULL::tsquery ELSE to_tsquery('simple', ${text.tsquery}::text) END AS ar,
                 CASE WHEN ${text.tsquery}::text IS NULL THEN NULL::tsquery ELSE nullif(to_tsquery('english', ${text.tsquery}::text)::text, '')::tsquery END AS en,
                 CASE WHEN ${text.fuzzy}::boolean THEN ${[...text.words]}::text[] ELSE '{}'::text[] END AS words,
                 ${text.barcode}::text AS barcode
        ) q
        CROSS JOIN LATERAL (
          SELECT coalesce(bool_and(word_similarity(w, d.fuzzy_text) >= ${FUZZY_THRESHOLD}), false) AS all_words,
                 coalesce(avg(word_similarity(w, d.fuzzy_text)), 0) AS similarity
          FROM unnest(q.words) AS w
        ) f
        WHERE (q.ar IS NOT NULL AND d.language_code <> 'en' AND d.vector @@ q.ar)
           OR (q.en IS NOT NULL AND d.language_code = 'en' AND d.vector @@ q.en)
           OR f.all_words
           OR (q.barcode IS NOT NULL AND d.barcode = q.barcode)
        GROUP BY d.product_id
      )`;
  }

  private orderBy(params: SearchParams): RawBuilder<unknown> {
    switch (params.sort) {
      case 'relevance':
        return sql`f.score DESC, f.in_stock DESC, f.published_at DESC, f.product_id`;
      case 'price_asc':
        return sql`f.from_price ASC NULLS LAST, f.score DESC, f.product_id`;
      case 'price_desc':
        return sql`f.from_price DESC NULLS LAST, f.score DESC, f.product_id`;
      case 'newest':
        return sql`f.published_at DESC, f.product_id DESC`;
    }
  }
}

interface SynonymGroupRow {
  readonly id: string;
  readonly languageCode: string;
  readonly createdAt: Date;
}

const SYNONYM_WORD_KEY = 'synonym_words_language_stem_key';

export class KyselyLexiconRepository implements LexiconRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async stopWords(language: string): Promise<readonly LexiconWord[]> {
    return this.db.query
      .selectFrom('stopWords')
      .select(['word', 'stem'])
      .where('languageCode', '=', language)
      .orderBy('word')
      .execute();
  }

  async replaceStopWords(
    language: string,
    words: readonly string[],
    createdBy: string | null,
  ): Promise<readonly LexiconWord[]> {
    await this.db.query.deleteFrom('stopWords').where('languageCode', '=', language).execute();
    if (words.length > 0) {
      await sql`
        INSERT INTO search.stop_words (language_code, stem, word, created_by)
        SELECT DISTINCT ON (search.normalize_text(w)) ${language}::text, search.normalize_text(w), w, ${createdBy}::uuid
        FROM unnest(${[...words]}::text[]) AS w
        WHERE search.normalize_text(w) <> ''
      `.execute(this.db.query);
    }
    return this.stopWords(language);
  }

  async synonymGroups(language: string): Promise<readonly SynonymGroup[]> {
    const groups = await this.db.query
      .selectFrom('synonymGroups')
      .select(['id', 'languageCode', 'createdAt'])
      .where('languageCode', '=', language)
      .orderBy('createdAt')
      .orderBy('id')
      .execute();
    return this.withWords(groups);
  }

  async findSynonymGroup(id: string): Promise<SynonymGroup | undefined> {
    const group = await this.db.query
      .selectFrom('synonymGroups')
      .select(['id', 'languageCode', 'createdAt'])
      .where('id', '=', id)
      .executeTakeFirst();
    if (group === undefined) return undefined;
    return (await this.withWords([group]))[0];
  }

  async createSynonymGroup(
    language: string,
    words: readonly string[],
    createdBy: string | null,
  ): Promise<SynonymGroup> {
    const stems = await this.stemsOf(words);
    const taken = await this.db.query
      .selectFrom('synonymWords')
      .select(['stem', 'word'])
      .where('languageCode', '=', language)
      .where(
        'stem',
        'in',
        stems.filter((stem) => stem !== ''),
      )
      .executeTakeFirst();
    if (taken !== undefined) {
      const index = stems.indexOf(taken.stem);
      throw new DomainError('search.synonym_conflict', { word: words[index] ?? taken.word });
    }
    const group = await this.db.query
      .insertInto('synonymGroups')
      .values({ languageCode: language, createdBy })
      .returning(['id', 'languageCode', 'createdAt'])
      .executeTakeFirstOrThrow();
    try {
      await sql`
        INSERT INTO search.synonym_words (group_id, language_code, stem, word)
        SELECT DISTINCT ON (search.normalize_text(w)) ${group.id}::uuid, ${language}::text, search.normalize_text(w), w
        FROM unnest(${[...words]}::text[]) AS w
        WHERE search.normalize_text(w) <> ''
      `.execute(this.db.query);
    } catch (error) {
      if (
        error instanceof DatabaseQueryError &&
        error.sqlState === '23505' &&
        error.constraint === SYNONYM_WORD_KEY
      ) {
        throw new DomainError('search.synonym_conflict', { word: words[0] ?? '' });
      }
      throw error;
    }
    const [created] = await this.withWords([group]);
    if (created === undefined) throw new Error('synonym group vanished');
    return created;
  }

  async deleteSynonymGroup(id: string): Promise<boolean> {
    const deleted = await this.db.query
      .deleteFrom('synonymGroups')
      .where('id', '=', id)
      .returning('id')
      .executeTakeFirst();
    return deleted !== undefined;
  }

  async stemsOf(words: readonly string[]): Promise<readonly string[]> {
    if (words.length === 0) return [];
    const result = await sql<{ stem: string }>`
      SELECT search.normalize_text(w) AS stem
      FROM unnest(${[...words]}::text[]) WITH ORDINALITY AS t (w, n)
      ORDER BY n
    `.execute(this.db.query);
    return result.rows.map((row) => row.stem);
  }

  private async withWords(groups: readonly SynonymGroupRow[]): Promise<SynonymGroup[]> {
    if (groups.length === 0) return [];
    const words = await this.db.query
      .selectFrom('synonymWords')
      .select(['groupId', 'word', 'stem'])
      .where(
        'groupId',
        'in',
        groups.map((group) => group.id),
      )
      .orderBy('word')
      .execute();
    const byGroup = new Map<string, LexiconWord[]>();
    for (const row of words) {
      const list = byGroup.get(row.groupId) ?? [];
      list.push({ word: row.word, stem: row.stem });
      byGroup.set(row.groupId, list);
    }
    return groups.map((group) => ({
      id: group.id,
      languageCode: group.languageCode,
      createdAt: group.createdAt,
      words: byGroup.get(group.id) ?? [],
    }));
  }
}
