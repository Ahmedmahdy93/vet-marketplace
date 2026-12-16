// @ts-check
import { layOut } from './layout.js';
import { visualizationSettings } from './questions.js';

/**
 * Puts the owner metrics on Metabase, idempotently: the reports database (added or updated when a
 * connection is given, else found by name), one collection, one question per SQL file (created,
 * or updated when the file changed) and the dashboard that shows them in the files' order. The
 * files are the source of truth: a question or the dashboard changed by hand in Metabase is put
 * back on the next run, and a question in the collection that no file names is reported, never
 * deleted.
 *
 * @typedef {import('./metabase-api.js').Api} Api
 * @typedef {import('./questions.js').Question} Question
 * @typedef {{
 *   host: string;
 *   port: number;
 *   dbname: string;
 *   user: string;
 *   password: string;
 *   sslRootCertPath: string | null;
 * }} Connection
 * @typedef {{
 *   databaseName: string;
 *   connection: Connection | null;
 *   collectionName: string;
 *   dashboardName: string;
 *   questions: Question[];
 * }} Plan
 * @typedef {'created' | 'updated' | 'unchanged'} Change
 * @typedef {{
 *   databaseId: number;
 *   database: Change;
 *   collectionId: number;
 *   dashboardId: number;
 *   dashboard: Change;
 *   questions: Record<Change, string[]>;
 *   notInFiles: string[];
 * }} Outcome
 */

export const COLLECTION_DESCRIPTION =
  'Kept by apps/metabase in the repository: change the SQL files there and provision again. Changes made here to these questions or the dashboard are put back on the next run; make your own questions in another collection.';
export const DASHBOARD_DESCRIPTION =
  'The owner metrics, read from the analytics views (Cairo days, Egyptian pounds). Store orders count each store of a checkout once.';

/**
 * @param {Api} api
 * @param {Plan} plan
 * @returns {Promise<Outcome>}
 */
export async function provision(api, plan) {
  const { id: databaseId, change: database } = await ensureDatabase(api, plan);
  const collectionId = await ensureCollection(api, plan.collectionName);
  const items = await collectionItems(api, collectionId);

  /** @type {Record<Change, string[]>} */
  const questions = { created: [], updated: [], unchanged: [] };
  /** @type {Map<string, number>} */
  const cardIds = new Map();
  for (const question of plan.questions) {
    const body = cardBody(question, databaseId, collectionId);
    const existing = items.cards.get(question.name);
    if (existing === undefined) {
      /** @type {{ id: number }} */
      const card = await api.post('/api/card', body);
      cardIds.set(question.name, card.id);
      questions.created.push(question.name);
      continue;
    }
    cardIds.set(question.name, existing);
    const current = await api.get(`/api/card/${String(existing)}`);
    if (sameCard(current, body)) {
      questions.unchanged.push(question.name);
    } else {
      await api.put(`/api/card/${String(existing)}`, body);
      questions.updated.push(question.name);
    }
  }
  const wanted = new Set(plan.questions.map((question) => question.name));
  const notInFiles = [...items.cards.keys()].filter((name) => !wanted.has(name)).sort();

  const { id: dashboardId, change: dashboard } = await ensureDashboard(
    api,
    plan,
    collectionId,
    items.dashboards.get(plan.dashboardName),
    cardIds,
  );
  return { databaseId, database, collectionId, dashboardId, dashboard, questions, notInFiles };
}

/**
 * @param {Api} api
 * @param {Plan} plan
 * @returns {Promise<{ id: number; change: Change }>}
 */
async function ensureDatabase(api, plan) {
  /** @type {{ id: number; name: string }[]} */
  const databases = listOf(await api.get('/api/database'));
  const found = databases.find((database) => database.name === plan.databaseName);
  if (plan.connection === null) {
    if (!found) {
      throw new Error(
        `Metabase has no database named "${plan.databaseName}": add it there, or set REPORTS_DB_HOST and the other REPORTS_DB_ values so provisioning adds it.`,
      );
    }
    return { id: found.id, change: 'unchanged' };
  }
  const body = databaseBody(plan.databaseName, plan.connection);
  if (found) {
    // The password cannot be read back to compare, so a given connection is always written.
    await api.put(`/api/database/${String(found.id)}`, body);
    return { id: found.id, change: 'updated' };
  }
  /** @type {{ id: number }} */
  const created = await api.post('/api/database', body);
  return { id: created.id, change: 'created' };
}

/**
 * The reports database as Metabase's PostgreSQL driver takes it: only the analytics schema is
 * synced, and with a CA bundle the certificate and host name are verified.
 * @param {string} name
 * @param {Connection} connection
 */
export function databaseBody(name, connection) {
  const tls =
    connection.sslRootCertPath === null
      ? { ssl: false }
      : {
          ssl: true,
          'ssl-mode': 'verify-full',
          'ssl-root-cert-options': 'local',
          'ssl-root-cert-path': connection.sslRootCertPath,
          'ssl-use-client-auth': false,
        };
  return {
    engine: 'postgres',
    name,
    details: {
      host: connection.host,
      port: connection.port,
      dbname: connection.dbname,
      user: connection.user,
      password: connection.password,
      ...tls,
      'tunnel-enabled': false,
      'schema-filters-type': 'inclusion',
      'schema-filters-patterns': 'analytics',
      'advanced-options': true,
      'json-unfolding': false,
      auto_run_queries: true,
      refingerprint: false,
    },
    is_full_sync: true,
    auto_run_queries: true,
  };
}

/** @param {Api} api @param {string} name @returns {Promise<number>} */
async function ensureCollection(api, name) {
  /** @type {{ id: number | string; name: string; location?: string; archived?: boolean; personal_owner_id?: number | null }[]} */
  const collections = listOf(await api.get('/api/collection'));
  const found = collections.find(
    (collection) =>
      typeof collection.id === 'number' &&
      collection.name === name &&
      collection.location === '/' &&
      !collection.archived &&
      collection.personal_owner_id == null,
  );
  if (found && typeof found.id === 'number') return found.id;
  /** @type {{ id: number }} */
  const created = await api.post('/api/collection', {
    name,
    description: COLLECTION_DESCRIPTION,
    parent_id: null,
  });
  return created.id;
}

/**
 * @param {Api} api @param {number} collectionId
 * @returns {Promise<{ cards: Map<string, number>; dashboards: Map<string, number> }>}
 */
async function collectionItems(api, collectionId) {
  /** @type {{ id: number; name: string; model: string }[]} */
  const items = listOf(
    await api.get(`/api/collection/${String(collectionId)}/items?models=card&models=dashboard`),
  );
  /** @param {string} model */
  const byName = (model) =>
    new Map(
      items
        .filter((item) => item.model === model)
        .sort((a, b) => a.id - b.id)
        .map((item) => [item.name, item.id]),
    );
  return { cards: byName('card'), dashboards: byName('dashboard') };
}

/**
 * A native question in Metabase's query format (MBQL 5, as Metabase 0.64 stores it).
 * @param {Question} question @param {number} databaseId @param {number} collectionId
 */
export function cardBody(question, databaseId, collectionId) {
  return {
    name: question.name,
    description: question.description,
    type: 'question',
    display: question.display,
    visualization_settings: visualizationSettings(question),
    collection_id: collectionId,
    dataset_query: {
      'lib/type': 'mbql/query',
      database: databaseId,
      stages: [{ 'lib/type': 'mbql.stage/native', native: question.sql }],
    },
  };
}

/**
 * @param {any} current the card as Metabase answers it
 * @param {ReturnType<typeof cardBody>} wanted
 */
function sameCard(current, wanted) {
  const query = current?.dataset_query ?? {};
  const sql = query.stages?.[0]?.native ?? query.native?.query;
  return (
    current?.description === wanted.description &&
    current?.display === wanted.display &&
    current?.collection_id === wanted.collection_id &&
    query.database === wanted.dataset_query.database &&
    sql === wanted.dataset_query.stages[0]?.native &&
    stable(current?.visualization_settings ?? {}) === stable(wanted.visualization_settings)
  );
}

/**
 * @param {Api} api
 * @param {Plan} plan
 * @param {number} collectionId
 * @param {number | undefined} existing
 * @param {Map<string, number>} cardIds
 * @returns {Promise<{ id: number; change: Change }>}
 */
async function ensureDashboard(api, plan, collectionId, existing, cardIds) {
  /** @type {Change} */
  let change = 'unchanged';
  let id = existing;
  if (id === undefined) {
    /** @type {{ id: number }} */
    const created = await api.post('/api/dashboard', {
      name: plan.dashboardName,
      description: DASHBOARD_DESCRIPTION,
      collection_id: collectionId,
    });
    id = created.id;
    change = 'created';
  }
  /** @type {{ description?: string; width?: string; dashcards?: { id: number; card_id: number | null; row: number; col: number; size_x: number; size_y: number }[] }} */
  const current = await api.get(`/api/dashboard/${String(id)}`);
  const places = layOut(plan.questions);
  const wanted = plan.questions.map((question, index) => {
    const place = places[index];
    const cardId = cardIds.get(question.name);
    if (!place || cardId === undefined) throw new Error(`No card for "${question.name}"`);
    return {
      card_id: cardId,
      row: place.row,
      col: place.col,
      size_x: place.sizeX,
      size_y: place.sizeY,
    };
  });
  const dashcards = current.dashcards ?? [];
  const layout = (/** @type {typeof wanted} */ cards) =>
    stable(
      cards
        .map(({ card_id, row, col, size_x, size_y }) => [row, col, card_id, size_x, size_y])
        .sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]),
    );
  if (
    current.description === DASHBOARD_DESCRIPTION &&
    current.width === 'full' &&
    layout(
      dashcards.map(({ card_id, row, col, size_x, size_y }) => ({
        card_id: card_id ?? -1,
        row,
        col,
        size_x,
        size_y,
      })),
    ) === layout(wanted)
  ) {
    return { id, change };
  }
  // A card already on the dashboard keeps its place's id; new ones get negative ids.
  const kept = new Map(dashcards.map((card) => [card.card_id, card.id]));
  await api.put(`/api/dashboard/${String(id)}`, {
    description: DASHBOARD_DESCRIPTION,
    width: 'full',
    tabs: [],
    dashcards: wanted.map((card, index) => ({
      id: kept.get(card.card_id) ?? -(index + 1),
      ...card,
      parameter_mappings: [],
      visualization_settings: {},
    })),
  });
  return { id, change: change === 'created' ? 'created' : 'updated' };
}

/** Metabase answers some lists bare and some as `{ data }`. @param {any} answer @returns {any[]} */
function listOf(answer) {
  if (Array.isArray(answer)) return answer;
  if (answer && Array.isArray(answer.data)) return answer.data;
  throw new Error('Metabase answered something that is not a list');
}

/** JSON with object keys sorted, to compare values. @param {unknown} value @returns {string} */
function stable(value) {
  return JSON.stringify(value, (_key, inner) =>
    inner && typeof inner === 'object' && !Array.isArray(inner)
      ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => a.localeCompare(b)))
      : inner,
  );
}
