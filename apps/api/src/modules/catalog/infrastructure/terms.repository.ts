import { type RawBuilder, sql } from 'kysely';
import type { ModuleDatabase } from '../../../shared/database/module-database.js';
import type {
  NewTermRecord,
  ProductsRepository,
  TermListFilter,
  TermRecordChanges,
  TermsRepository,
} from '../application/ports.js';
import {
  type Term,
  type TermKind,
  type TermRecord,
  TERM_RULES,
  type TermTranslation,
  translationKey,
} from '../domain/term.js';
import type { DB } from './database.types.js';

/**
 * One table per kind, all of the same shape (see the terms changeset): the term's own row, its
 * translations keyed by the kind's key column, and for categories and brands the slug history.
 */
interface TermTables {
  readonly entity: string;
  readonly translations: string;
  readonly slugs: string | null;
  /** The column of the translation and slug tables that names the term. */
  readonly key: string;
}

const TABLES: Readonly<Record<TermKind, TermTables>> = {
  category: {
    entity: 'categories',
    translations: 'category_translations',
    slugs: 'category_slugs',
    key: 'category_id',
  },
  brand: {
    entity: 'brands',
    translations: 'brand_translations',
    slugs: 'brand_slugs',
    key: 'brand_id',
  },
  manufacturer: {
    entity: 'manufacturers',
    translations: 'manufacturer_translations',
    slugs: null,
    key: 'manufacturer_id',
  },
  species: {
    entity: 'species',
    translations: 'species_translations',
    slugs: null,
    key: 'species_code',
  },
  active_ingredient: {
    entity: 'active_ingredients',
    translations: 'active_ingredient_translations',
    slugs: null,
    key: 'active_ingredient_id',
  },
  pack_unit: {
    entity: 'pack_units',
    translations: 'pack_unit_translations',
    slugs: null,
    key: 'pack_unit_code',
  },
};

/** Column names as the CamelCasePlugin returns them. */
interface EntityRow {
  id: string;
  code: string | null;
  parentId: string | null;
  level: number | null;
  position: number | null;
  version: string;
  createdAt: Date;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
}

interface TranslationRow {
  termKey: string;
  languageCode: string;
  name: string;
  description: string | null;
  slug: string | null;
}

function toRecord(kind: TermKind, row: EntityRow): TermRecord {
  return {
    kind,
    id: row.id,
    code: row.code,
    parentId: row.parentId,
    level: row.level,
    position: row.position,
    version: Number(row.version),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    updatedBy: row.updatedBy,
    deletedAt: row.deletedAt,
  };
}

/**
 * The six kinds share one implementation: the tables differ only in name and in which optional
 * columns exist, so the queries are composed with `sql` and the kind's table names.
 */
export class KyselyTermsRepository implements TermsRepository {
  constructor(
    private readonly db: ModuleDatabase<DB>,
    private readonly products: ProductsRepository,
  ) {}

  private table(name: string): RawBuilder<unknown> {
    return sql.table(`${this.db.schema}.${name}`);
  }

  /** The term's row as every kind presents it: missing columns come back null. */
  private entityColumns(kind: TermKind): RawBuilder<unknown> {
    const rules = TERM_RULES[kind];
    const code = rules.hasCode ? sql.ref('code') : sql`null::text`;
    const parentId = rules.hasParent ? sql.ref('parent_id') : sql`null::uuid`;
    const level = rules.hasParent ? sql.ref('level') : sql`null::smallint`;
    const position = rules.hasParent ? sql.ref('position') : sql`null::integer`;
    const deletedAt = rules.softDelete ? sql.ref('deleted_at') : sql`null::timestamptz`;
    return sql`id, ${code} as code, ${parentId} as parent_id, ${level} as level, ${position} as position, version, created_at, updated_at, updated_by, ${deletedAt} as deleted_at`;
  }

  private async entities(kind: TermKind, where: RawBuilder<unknown>): Promise<TermRecord[]> {
    const rules = TERM_RULES[kind];
    const order = rules.hasParent ? sql`position, created_at, id` : sql`created_at, id`;
    const result =
      await sql<EntityRow>`select ${this.entityColumns(kind)} from ${this.table(TABLES[kind].entity)} where ${where} order by ${order}`.execute(
        this.db.query,
      );
    return result.rows.map((row) => toRecord(kind, row));
  }

  private async translations(
    kind: TermKind,
    records: readonly TermRecord[],
  ): Promise<Map<string, TermTranslation[]>> {
    const byKey = new Map<string, TermTranslation[]>();
    if (records.length === 0) return byKey;
    const rules = TERM_RULES[kind];
    const tables = TABLES[kind];
    const description = rules.hasDescription ? sql.ref('description') : sql`null::text`;
    const slug = rules.hasSlug ? sql.ref('slug') : sql`null::text`;
    const keys = records.map(translationKey);
    const result =
      await sql<TranslationRow>`select ${sql.ref(tables.key)} as term_key, language_code, name, ${description} as description, ${slug} as slug from ${this.table(tables.translations)} where ${sql.ref(tables.key)} in (${sql.join(keys)}) order by language_code`.execute(
        this.db.query,
      );
    for (const row of result.rows) {
      const list = byKey.get(row.termKey) ?? [];
      list.push({
        languageCode: row.languageCode,
        name: row.name,
        description: row.description,
        slug: row.slug,
      });
      byKey.set(row.termKey, list);
    }
    return byKey;
  }

  private async withTranslations(kind: TermKind, records: readonly TermRecord[]): Promise<Term[]> {
    const translations = await this.translations(kind, records);
    return records.map((record) => ({
      ...record,
      translations: translations.get(translationKey(record)) ?? [],
    }));
  }

  async find(kind: TermKind, id: string): Promise<Term | undefined> {
    const [term] = await this.withTranslations(kind, await this.entities(kind, sql`id = ${id}`));
    return term;
  }

  async findByCode(kind: TermKind, code: string): Promise<Term | undefined> {
    if (!TERM_RULES[kind].hasCode) return undefined;
    const [term] = await this.withTranslations(
      kind,
      await this.entities(kind, sql`code = ${code}`),
    );
    return term;
  }

  async findBySlug(
    kind: TermKind,
    languageCode: string,
    slug: string,
  ): Promise<{ readonly term: Term; readonly current: boolean } | undefined> {
    const tables = TABLES[kind];
    if (tables.slugs === null) return undefined;
    const owner = await sql<{
      termKey: string;
    }>`select ${sql.ref(tables.key)} as term_key from ${this.table(tables.slugs)} where language_code = ${languageCode} and slug = ${slug}`.execute(
      this.db.query,
    );
    const key = owner.rows[0]?.termKey;
    if (key === undefined) return undefined;
    const [term] = await this.withTranslations(kind, await this.entities(kind, sql`id = ${key}`));
    if (term === undefined) return undefined;
    const translation = term.translations.find((row) => row.languageCode === languageCode);
    return { term, current: translation?.slug === slug };
  }

  async list(kind: TermKind, filter: TermListFilter): Promise<readonly Term[]> {
    const rules = TERM_RULES[kind];
    const conditions: RawBuilder<unknown>[] = [sql`true`];
    if (rules.softDelete && !filter.includeDeleted) conditions.push(sql`deleted_at is null`);
    if (rules.hasParent && filter.parentId !== undefined) {
      conditions.push(
        filter.parentId === null ? sql`parent_id is null` : sql`parent_id = ${filter.parentId}`,
      );
    }
    return this.withTranslations(kind, await this.entities(kind, sql.join(conditions, sql` and `)));
  }

  async insert(kind: TermKind, record: NewTermRecord, now: Date): Promise<TermRecord | undefined> {
    const rules = TERM_RULES[kind];
    const table = this.table(TABLES[kind].entity);
    const columns = this.entityColumns(kind);
    let result;
    if (rules.hasCode) {
      result =
        await sql<EntityRow>`insert into ${table} (code, created_at, updated_at, updated_by) values (${record.code}, ${now}, ${now}, ${record.updatedBy}) on conflict (code) do nothing returning ${columns}`.execute(
          this.db.query,
        );
    } else if (rules.hasParent) {
      result =
        await sql<EntityRow>`insert into ${table} (parent_id, level, position, created_at, updated_at, updated_by) values (${record.parentId}, ${record.level}, ${record.position}, ${now}, ${now}, ${record.updatedBy}) returning ${columns}`.execute(
          this.db.query,
        );
    } else {
      result =
        await sql<EntityRow>`insert into ${table} (created_at, updated_at, updated_by) values (${now}, ${now}, ${record.updatedBy}) returning ${columns}`.execute(
          this.db.query,
        );
    }
    const [row] = result.rows;
    return row === undefined ? undefined : toRecord(kind, row);
  }

  async update(
    kind: TermKind,
    id: string,
    changes: TermRecordChanges,
    expectedVersion: number,
    updatedBy: string,
    now: Date,
  ): Promise<TermRecord | undefined> {
    const rules = TERM_RULES[kind];
    const sets = [
      sql`version = version + 1`,
      sql`updated_at = ${now}`,
      sql`updated_by = ${updatedBy}`,
    ];
    if (rules.hasParent) {
      if (changes.parentId !== undefined) sets.push(sql`parent_id = ${changes.parentId}`);
      if (changes.level !== undefined) sets.push(sql`level = ${changes.level}`);
      if (changes.position !== undefined) sets.push(sql`position = ${changes.position}`);
    }
    const alive = rules.softDelete ? sql` and deleted_at is null` : sql``;
    const result =
      await sql<EntityRow>`update ${this.table(TABLES[kind].entity)} set ${sql.join(sets, sql`, `)} where id = ${id} and version = ${String(expectedVersion)}${alive} returning ${this.entityColumns(kind)}`.execute(
        this.db.query,
      );
    const [row] = result.rows;
    return row === undefined ? undefined : toRecord(kind, row);
  }

  async softDelete(
    kind: TermKind,
    id: string,
    expectedVersion: number,
    updatedBy: string,
    now: Date,
  ): Promise<TermRecord | undefined> {
    if (!TERM_RULES[kind].softDelete) throw new Error(`${kind} is deleted outright, not marked`);
    const result =
      await sql<EntityRow>`update ${this.table(TABLES[kind].entity)} set deleted_at = ${now}, version = version + 1, updated_at = ${now}, updated_by = ${updatedBy} where id = ${id} and version = ${String(expectedVersion)} and deleted_at is null returning ${this.entityColumns(kind)}`.execute(
        this.db.query,
      );
    const [row] = result.rows;
    return row === undefined ? undefined : toRecord(kind, row);
  }

  async delete(term: TermRecord): Promise<void> {
    const tables = TABLES[term.kind];
    if (tables.slugs !== null) throw new Error(`${term.kind} keeps its rows and is marked deleted`);
    await sql`delete from ${this.table(tables.translations)} where ${sql.ref(tables.key)} = ${translationKey(term)}`.execute(
      this.db.query,
    );
    await sql`delete from ${this.table(tables.entity)} where id = ${term.id}`.execute(
      this.db.query,
    );
  }

  async reserveSlug(term: TermRecord, languageCode: string, slug: string): Promise<boolean> {
    const tables = TABLES[term.kind];
    if (tables.slugs === null) throw new Error(`${term.kind} has no slugs`);
    const key = translationKey(term);
    const inserted = await sql<{
      owner: string;
    }>`insert into ${this.table(tables.slugs)} (${sql.ref(tables.key)}, language_code, slug) values (${key}, ${languageCode}, ${slug}) on conflict (language_code, slug) do nothing returning ${sql.ref(tables.key)} as owner`.execute(
      this.db.query,
    );
    if (inserted.rows.length > 0) return true;
    const existing = await sql<{
      owner: string;
    }>`select ${sql.ref(tables.key)} as owner from ${this.table(tables.slugs)} where language_code = ${languageCode} and slug = ${slug}`.execute(
      this.db.query,
    );
    return existing.rows[0]?.owner === key;
  }

  async upsertTranslation(term: TermRecord, translation: TermTranslation): Promise<void> {
    const rules = TERM_RULES[term.kind];
    const tables = TABLES[term.kind];
    const columns = [sql.ref(tables.key), sql.ref('language_code'), sql.ref('name')];
    const values = [
      sql`${translationKey(term)}`,
      sql`${translation.languageCode}`,
      sql`${translation.name}`,
    ];
    const updates = [sql`name = excluded.name`];
    if (rules.hasDescription) {
      columns.push(sql.ref('description'));
      values.push(sql`${translation.description}`);
      updates.push(sql`description = excluded.description`);
    }
    if (rules.hasSlug) {
      columns.push(sql.ref('slug'));
      values.push(sql`${translation.slug}`);
      updates.push(sql`slug = excluded.slug`);
    }
    await sql`insert into ${this.table(tables.translations)} (${sql.join(columns)}) values (${sql.join(values)}) on conflict (${sql.ref(tables.key)}, language_code) do update set ${sql.join(updates, sql`, `)}`.execute(
      this.db.query,
    );
  }

  async isNameTaken(
    kind: TermKind,
    languageCode: string,
    name: string,
    exceptKey: string,
  ): Promise<boolean> {
    const tables = TABLES[kind];
    const result = await sql<{
      one: number;
    }>`select 1 as one from ${this.table(tables.translations)} where language_code = ${languageCode} and lower(name) = lower(${name}) and ${sql.ref(tables.key)} <> ${exceptKey} limit 1`.execute(
      this.db.query,
    );
    return result.rows.length > 0;
  }

  async hasActiveChildren(categoryId: string): Promise<boolean> {
    const result = await sql<{
      one: number;
    }>`select 1 as one from ${this.table('categories')} where parent_id = ${categoryId} and deleted_at is null limit 1`.execute(
      this.db.query,
    );
    return result.rows.length > 0;
  }

  /** Live products point at every kind; sub-categories at a category. */
  async isInUse(term: TermRecord): Promise<boolean> {
    if (TERM_RULES[term.kind].hasParent && (await this.hasActiveChildren(term.id))) return true;
    return (await this.products.countByTerm(term)) > 0;
  }
}
