import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import {
  REPORTS_REPOSITORY,
  type ReportsRepository,
} from '../../src/modules/analytics/application/ports.js';
import { cairoDay } from '../../src/modules/analytics/domain/report-period.js';
import { createTestDatabase, type TestDatabase } from '../database/support.js';

/**
 * Metabase reads the analytics views as the `metabase` role and nothing else (architecture doc,
 * "Analytics"), and the owner metrics in apps/metabase/questions run as that role; the store
 * reports read through the reporting connection (the replica in production).
 */

const QUESTIONS = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../metabase/questions',
);

const TEMPLATE = process.env.DB_NAME ?? 'vet';

function masterClient(database: string): pg.Client {
  const env = process.env;
  return new pg.Client({
    host: env.DB_HOST ?? 'localhost',
    port: Number.parseInt(env.DB_PORT ?? '5432', 10),
    user: env.DB_MASTER_USER ?? 'vet',
    password: env.DB_MASTER_PASSWORD ?? 'vet',
    database,
  });
}

/** Runs one question's SQL as the metabase role, in a transaction that is rolled back. */
async function asMetabase(client: pg.Client, sql: string): Promise<Record<string, unknown>[]> {
  await client.query('BEGIN');
  try {
    await client.query('SET LOCAL ROLE metabase');
    const result = await client.query(sql);
    return result.rows as Record<string, unknown>[];
  } finally {
    await client.query('ROLLBACK');
  }
}

function questionFiles(): { file: string; sql: string }[] {
  return readdirSync(QUESTIONS)
    .filter((file) => file.endsWith('.sql'))
    .sort()
    .map((file) => ({ file, sql: readFileSync(path.join(QUESTIONS, file), 'utf8') }));
}

describe('Metabase (database)', () => {
  let database: TestDatabase;
  let master: pg.Client;

  beforeAll(async () => {
    database = await createTestDatabase();
    master = masterClient(database.name);
    await master.connect();
  });

  afterAll(async () => {
    await master.end();
    await database.drop();
  });

  it('lets the metabase role read every analytics view and no table anywhere', async () => {
    const { rows: views } = await master.query<{ name: string }>(
      `SELECT viewname AS name FROM pg_views WHERE schemaname = 'analytics' ORDER BY 1`,
    );
    const { rows: readable } = await master.query<{ name: string; kind: string }>(
      `SELECT n.nspname || '.' || c.relname AS name, c.relkind::text AS kind
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE c.relkind IN ('r', 'v', 'm', 'p', 'f')
          AND n.nspname NOT IN ('pg_catalog', 'information_schema')
          AND has_table_privilege('metabase', c.oid, 'SELECT')
        ORDER BY 1`,
    );
    expect(views.length).toBeGreaterThanOrEqual(17);
    // A new view needs its grant in a changeset of its own (modules/analytics/changes).
    expect(readable).toEqual(views.map((view) => ({ name: `analytics.${view.name}`, kind: 'v' })));

    const { rows: schemas } = await master.query<{ name: string }>(
      `SELECT nspname AS name FROM pg_namespace
        WHERE has_schema_privilege('metabase', oid, 'USAGE')
          AND nspname NOT IN ('pg_catalog', 'information_schema')
          AND nspname NOT LIKE 'pg\\_toast%' AND nspname NOT LIKE 'pg\\_temp%'
        ORDER BY 1`,
    );
    // public: PostgreSQL's own USAGE for everyone, and no table there is readable.
    expect(schemas.map((schema) => schema.name)).toEqual(['analytics', 'public']);
    const { rows: writable } = await master.query<{ count: string }>(
      `SELECT count(*) AS count FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
          AND c.relkind IN ('r', 'v', 'm', 'p')
          AND (has_table_privilege('metabase', c.oid, 'INSERT')
            OR has_table_privilege('metabase', c.oid, 'UPDATE')
            OR has_table_privilege('metabase', c.oid, 'DELETE'))`,
    );
    expect(writable[0]?.count).toBe('0');
  });

  it('cuts the metabase role off after 30 seconds and lets it write nothing in the app database', async () => {
    // Per-database role settings stay with the migrated database, not with its test copies.
    const { rows } = await master.query<{ settings: string[] }>(
      `SELECT s.setconfig AS settings
         FROM pg_db_role_setting s
         JOIN pg_roles r ON r.oid = s.setrole
         JOIN pg_database d ON d.oid = s.setdatabase
        WHERE r.rolname = 'metabase' AND d.datname = $1`,
      [TEMPLATE],
    );
    expect(rows[0]?.settings.sort()).toEqual([
      'default_transaction_read_only=on',
      'idle_in_transaction_session_timeout=60s',
      'statement_timeout=30s',
    ]);
    const { rows: role } = await master.query<{ login: boolean; superuser: boolean }>(
      `SELECT rolcanlogin AS login, rolsuper OR rolcreaterole OR rolcreatedb OR rolbypassrls AS superuser
         FROM pg_roles WHERE rolname = 'metabase'`,
    );
    expect(role).toEqual([{ login: true, superuser: false }]);
  });

  it('runs every owner metric as the metabase role, over facts the projector would write', async () => {
    const seller = randomUUID();
    const category = randomUUID();
    const product = randomUUID();
    const order = randomUUID();
    await master.query(
      `INSERT INTO analytics.sellers (seller_id, store_name, is_platform, status, region_code, source_sequence)
       VALUES ($1, 'النيل للمستلزمات البيطرية', false, 'active', 'EG-C', 1)`,
      [seller],
    );
    await master.query(
      `INSERT INTO analytics.categories (category_id, parent_id, deleted, source_sequence)
       VALUES ($1, NULL, false, 1)`,
      [category],
    );
    await master.query(
      `INSERT INTO analytics.category_names (category_id, language_code, name)
       VALUES ($1, 'ar', 'لقاحات'), ($1, 'en', 'Vaccines')`,
      [category],
    );
    await master.query(
      `INSERT INTO analytics.products (product_id, category_id, brand_id, status, deleted, merged_into_id, source_sequence)
       VALUES ($1, $2, NULL, 'published', false, NULL, 1)`,
      [product, category],
    );
    await master.query(
      `INSERT INTO analytics.product_names (product_id, language_code, name)
       VALUES ($1, 'ar', 'لقاح نيوكاسل'), ($1, 'en', 'Newcastle vaccine')`,
      [product],
    );
    await master.query(
      `INSERT INTO analytics.order_facts (order_id, number, checkout_id, organization_id, seller_id,
          seller_is_platform, payment_method, region_code, placed_at, lines_total, delivery_fee,
          rounding_amount, total_due, commission_total, line_count, status, status_sequence, accepted_at)
       VALUES ($1, '1001-1', $2, $3, $4, false, 'cod', 'EG-C', now() - interval '1 hour', 1040.00,
          30.00, 0.00, 1070.00, 83.20, 1, 'accepted', 2, now() - interval '30 minutes')`,
      [order, randomUUID(), randomUUID(), seller],
    );
    await master.query(
      `INSERT INTO analytics.order_line_facts (order_line_id, order_id, position, offer_id, product_id,
          category_id, quantity, list_unit_price, unit_price, line_total, commission_percent, commission_amount)
       VALUES ($1, $2, 1, $3, $4, $5, 4, 260.00, 260.00, 1040.00, 8.00, 83.20)`,
      [randomUUID(), order, randomUUID(), product, category],
    );

    const files = questionFiles();
    expect(files.length).toBeGreaterThanOrEqual(19);
    const answers = new Map<string, Record<string, unknown>[]>();
    for (const { file, sql } of files) {
      answers.set(file, await asMetabase(master, sql));
    }
    const answer = (prefix: string) =>
      [...answers.entries()].find(([file]) => file.startsWith(prefix))?.[1] ?? [];

    expect(answer('01_')).toEqual([{ GMV: '1040.00' }]);
    expect(answer('02_')).toEqual([{ 'Store orders': '1' }]);
    expect(answer('09_')).toEqual([
      {
        Product: 'لقاح نيوكاسل',
        'Store orders': '1',
        Packs: '4',
        GMV: '1040.00',
        'Page views': '0',
      },
    ]);
    expect(answer('10_')).toEqual([{ Category: 'لقاحات', GMV: '1040.00', 'Store orders': '1' }]);
    expect(answer('13_')).toEqual([
      expect.objectContaining({
        Store: 'النيل للمستلزمات البيطرية',
        'Store orders': '1',
        'Average minutes to accept': '30',
      }),
    ]);
  });

  describe('store reports', () => {
    let app: INestApplication;

    beforeAll(async () => {
      process.env.AUTH_TOKEN_SECRET = 'a-test-secret-that-is-long-enough-for-hs256';
      process.env.JOBS_PREFIX = `test-${randomUUID().slice(0, 8)}`;
      const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
      app = moduleRef.createNestApplication({ logger: false });
      await app.init();
    });

    afterAll(async () => {
      await app.close();
    });

    it('read through the reporting connection, which opens only when a report is read', async () => {
      const sessions = async () => {
        const { rows } = await master.query<{ name: string }>(
          `SELECT DISTINCT application_name AS name FROM pg_stat_activity
            WHERE datname = $1 AND application_name LIKE 'api%' ORDER BY 1`,
          [database.name],
        );
        return rows.map((row) => row.name);
      };
      expect(await sessions()).not.toContain('api-reports');

      const today = cairoDay(new Date());
      const reports = app.get<ReportsRepository>(REPORTS_REPOSITORY);
      const days = await reports.salesByDay(randomUUID(), { from: today, to: today });

      expect(days).toHaveLength(0);
      expect(await sessions()).toContain('api-reports');
    });
  });
});
