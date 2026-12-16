// @ts-check
import { describe, expect, it } from 'vitest';
import { DASHBOARD_DESCRIPTION, databaseBody, provision } from './provision.js';
import { parseQuestion } from './questions.js';

/**
 * The parts of Metabase's API that provisioning calls, kept in memory. Every call is recorded
 * as `METHOD path`.
 */
class FakeMetabase {
  constructor() {
    /** @type {string[]} */
    this.calls = [];
    this.nextId = 1;
    /** @type {any[]} */
    this.databases = [];
    /** @type {any[]} */
    this.collections = [{ id: 'root', name: 'Our analytics' }];
    /** @type {Map<number, any>} */
    this.cards = new Map();
    /** @type {Map<number, any>} */
    this.dashboards = new Map();
  }

  /** @param {string} path */
  async get(path) {
    this.calls.push(`GET ${path}`);
    if (path === '/api/database') return { data: this.databases, total: this.databases.length };
    if (path === '/api/collection') return this.collections;
    const items = /^\/api\/collection\/(\d+)\/items/.exec(path);
    if (items) {
      const collectionId = Number(items[1]);
      return {
        data: [
          ...[...this.cards.values()]
            .filter((card) => card.collection_id === collectionId)
            .map((card) => ({ id: card.id, name: card.name, model: 'card' })),
          ...[...this.dashboards.values()]
            .filter((dashboard) => dashboard.collection_id === collectionId)
            .map((dashboard) => ({ id: dashboard.id, name: dashboard.name, model: 'dashboard' })),
        ],
      };
    }
    const card = /^\/api\/card\/(\d+)$/.exec(path);
    if (card) return structuredClone(this.cards.get(Number(card[1])));
    const dashboard = /^\/api\/dashboard\/(\d+)$/.exec(path);
    if (dashboard) return structuredClone(this.dashboards.get(Number(dashboard[1])));
    throw new Error(`unexpected GET ${path}`);
  }

  /** @param {string} path @param {any} body */
  async post(path, body) {
    this.calls.push(`POST ${path}`);
    const id = this.nextId++;
    if (path === '/api/database') this.databases.push({ ...body, id });
    else if (path === '/api/collection') this.collections.push({ ...body, id, location: '/' });
    else if (path === '/api/card') this.cards.set(id, { ...body, id });
    else if (path === '/api/dashboard') {
      this.dashboards.set(id, { ...body, id, width: 'fixed', dashcards: [] });
    } else throw new Error(`unexpected POST ${path}`);
    return { id };
  }

  /** @param {string} path @param {any} body */
  async put(path, body) {
    this.calls.push(`PUT ${path}`);
    const database = /^\/api\/database\/(\d+)$/.exec(path);
    if (database) {
      const index = this.databases.findIndex((entry) => entry.id === Number(database[1]));
      this.databases[index] = { ...body, id: Number(database[1]) };
      return {};
    }
    const card = /^\/api\/card\/(\d+)$/.exec(path);
    if (card) {
      this.cards.set(Number(card[1]), { ...body, id: Number(card[1]) });
      return {};
    }
    const dashboard = /^\/api\/dashboard\/(\d+)$/.exec(path);
    if (dashboard) {
      const current = this.dashboards.get(Number(dashboard[1]));
      const dashcards = body.dashcards.map((/** @type {any} */ card) => ({
        ...card,
        id: card.id < 0 ? this.nextId++ : card.id,
      }));
      this.dashboards.set(Number(dashboard[1]), { ...current, ...body, dashcards });
      return {};
    }
    throw new Error(`unexpected PUT ${path}`);
  }
}

/** @param {string} file @param {string} name @param {string} sql @param {string} [size] */
function question(file, name, sql, size = '12x6') {
  return parseQuestion(
    file,
    `-- name: ${name}\n-- description: About ${name}.\n-- display: table\n-- size: ${size}\n${sql}\n`,
  );
}

const QUESTIONS = [
  question('01_gmv.sql', 'GMV', 'SELECT 1 AS "GMV";', '24x3'),
  question('02_orders.sql', 'Orders', 'SELECT 2 AS "Orders";'),
  question('03_claims.sql', 'Claims', 'SELECT 3 AS "Claims";'),
];
const CONNECTION = {
  host: 'replica.example.rds.amazonaws.com',
  port: 5432,
  dbname: 'vet',
  user: 'metabase',
  password: 'secret-password',
  sslRootCertPath: '/app/certs/rds-combined-ca-bundle.pem',
};
/** @param {import('./questions.js').Question[]} questions @param {typeof CONNECTION | null} connection */
const plan = (questions = QUESTIONS, connection = CONNECTION) => ({
  databaseName: 'Marketplace',
  connection,
  collectionName: 'Owner metrics',
  dashboardName: 'Owner metrics',
  questions,
});

describe('provision', () => {
  it('adds the database, the collection, a question per file and the dashboard', async () => {
    const metabase = new FakeMetabase();
    const outcome = await provision(metabase, plan());

    expect(outcome).toMatchObject({
      database: 'created',
      dashboard: 'created',
      questions: { created: ['GMV', 'Orders', 'Claims'], updated: [], unchanged: [] },
      notInFiles: [],
    });
    expect(metabase.databases[0]).toMatchObject({
      engine: 'postgres',
      name: 'Marketplace',
      details: {
        user: 'metabase',
        ssl: true,
        'ssl-mode': 'verify-full',
        'ssl-root-cert-path': '/app/certs/rds-combined-ca-bundle.pem',
        'schema-filters-type': 'inclusion',
        'schema-filters-patterns': 'analytics',
      },
    });
    const card = [...metabase.cards.values()].find((entry) => entry.name === 'Orders');
    expect(card).toMatchObject({
      description: 'About Orders.',
      display: 'table',
      collection_id: outcome.collectionId,
      dataset_query: {
        database: outcome.databaseId,
        stages: [{ 'lib/type': 'mbql.stage/native', native: 'SELECT 2 AS "Orders"' }],
      },
    });
    const dashboard = metabase.dashboards.get(outcome.dashboardId);
    expect(dashboard).toMatchObject({ description: DASHBOARD_DESCRIPTION, width: 'full' });
    expect(
      dashboard.dashcards.map((/** @type {any} */ entry) => [
        metabase.cards.get(entry.card_id).name,
        entry.row,
        entry.col,
        entry.size_x,
        entry.size_y,
      ]),
    ).toEqual([
      ['GMV', 0, 0, 24, 3],
      ['Orders', 3, 0, 12, 6],
      ['Claims', 3, 12, 12, 6],
    ]);
  });

  it('changes nothing on a second run', async () => {
    const metabase = new FakeMetabase();
    await provision(metabase, plan());
    metabase.calls = [];

    const outcome = await provision(metabase, plan(QUESTIONS, null));

    expect(outcome).toMatchObject({
      database: 'unchanged',
      dashboard: 'unchanged',
      questions: { created: [], updated: [], unchanged: ['GMV', 'Orders', 'Claims'] },
    });
    expect(metabase.calls.filter((call) => !call.startsWith('GET'))).toEqual([]);
  });

  it('updates what a file changed, puts the dashboard back and leaves hand-made questions alone', async () => {
    const metabase = new FakeMetabase();
    const first = await provision(metabase, plan());
    await metabase.post('/api/card', { name: 'Made by hand', collection_id: first.collectionId });
    const dashboard = metabase.dashboards.get(first.dashboardId);
    dashboard.dashcards[1].col = 6;
    metabase.calls = [];

    const changed = [
      QUESTIONS[0],
      question('02_orders.sql', 'Orders', 'SELECT 20 AS "Orders";'),
      QUESTIONS[2],
    ].filter((entry) => entry !== undefined);
    const outcome = await provision(metabase, plan(changed));

    expect(outcome).toMatchObject({
      database: 'updated',
      dashboard: 'updated',
      questions: { created: [], updated: ['Orders'], unchanged: ['GMV', 'Claims'] },
      notInFiles: ['Made by hand'],
    });
    expect(metabase.calls.filter((call) => call.startsWith('PUT /api/card'))).toHaveLength(1);
    const after = metabase.dashboards.get(first.dashboardId);
    expect(after.dashcards.map((/** @type {any} */ entry) => entry.col)).toEqual([0, 0, 12]);
    // The dashboard's places keep their ids: nothing is removed and added again.
    expect(after.dashcards.map((/** @type {any} */ entry) => entry.id)).toEqual(
      dashboard.dashcards.map((/** @type {any} */ entry) => entry.id),
    );
  });

  it('asks for a connection when Metabase does not know the database', async () => {
    await expect(provision(new FakeMetabase(), plan(QUESTIONS, null))).rejects.toThrow(
      /no database named "Marketplace".*REPORTS_DB_HOST/,
    );
  });
});

describe('databaseBody', () => {
  it('connects without TLS only when no CA bundle is given (local runs)', () => {
    expect(databaseBody('Local', { ...CONNECTION, sslRootCertPath: null }).details).toMatchObject({
      ssl: false,
    });
    expect(
      databaseBody('Local', { ...CONNECTION, sslRootCertPath: null }).details,
    ).not.toHaveProperty('ssl-mode');
  });
});
