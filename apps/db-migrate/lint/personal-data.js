// @ts-check
/**
 * The personal-data registry (architecture doc, "Data protection"): each module's
 * `personal-data.yaml` lists every column whose name suggests personal data and what erasure
 * does to it. `personal-data-columns.sql` finds such columns in the migrated database; this
 * module compares the two.
 */

export const ERASURE_ACTIONS = /** @type {const} */ (['clear', 'keep', 'none']);

/** @typedef {{ erasure: (typeof ERASURE_ACTIONS)[number], note?: string }} Entry */
/** @typedef {{ columns: Record<string, Entry> }} Registry */

const COLUMN_KEY = /^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/;

/**
 * Checks one parsed `personal-data.yaml`. Returns the problems, and the registry when there are none.
 * @param {string} module
 * @param {unknown} doc
 * @returns {{ problems: string[], registry: Registry | undefined }}
 */
export function validateRegistry(module, doc) {
  const file = `modules/${module}/personal-data.yaml`;
  /** @type {string[]} */
  const problems = [];
  if (typeof doc !== 'object' || doc === null || Array.isArray(doc)) {
    return { problems: [`${file}: must be a mapping with a "columns" key`], registry: undefined };
  }
  const columns = /** @type {Record<string, unknown>} */ (doc).columns;
  if (typeof columns !== 'object' || columns === null || Array.isArray(columns)) {
    return {
      problems: [`${file}: "columns" must map table.column to an entry`],
      registry: undefined,
    };
  }
  /** @type {Record<string, Entry>} */
  const entries = {};
  for (const [key, value] of Object.entries(columns)) {
    if (!COLUMN_KEY.test(key)) {
      problems.push(`${file}: "${key}" is not a table.column name`);
      continue;
    }
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      problems.push(
        `${file}: ${key} must be a mapping with "erasure" (${ERASURE_ACTIONS.join(', ')})`,
      );
      continue;
    }
    const entry = /** @type {Record<string, unknown>} */ (value);
    const erasure = entry.erasure;
    if (typeof erasure !== 'string' || !ERASURE_ACTIONS.includes(/** @type {never} */ (erasure))) {
      problems.push(`${file}: ${key} needs erasure: ${ERASURE_ACTIONS.join(' | ')}`);
      continue;
    }
    const note = entry.note;
    if (note !== undefined && (typeof note !== 'string' || note.trim() === '')) {
      problems.push(`${file}: ${key} has an empty note`);
      continue;
    }
    if (erasure !== 'clear' && note === undefined) {
      problems.push(
        `${file}: ${key} is "${erasure}": say why in a note (tax law, not a person, ...)`,
      );
      continue;
    }
    for (const other of Object.keys(entry)) {
      if (other !== 'erasure' && other !== 'note')
        problems.push(`${file}: ${key} has an unknown key "${other}"`);
    }
    entries[key] = {
      erasure: /** @type {Entry['erasure']} */ (erasure),
      ...(note === undefined ? {} : { note }),
    };
  }
  return { problems, registry: problems.length === 0 ? { columns: entries } : undefined };
}

/**
 * Compares the columns the database has with what the registries list.
 * @param {{ columns: readonly string[], registries: ReadonlyMap<string, Registry> }} input
 *   `columns` are `schema.table.column` lines from personal-data-columns.sql; `registries` map a
 *   module (schema) to its validated registry.
 * @returns {string[]} problems; empty when the registries match the database
 */
export function checkPersonalData({ columns, registries }) {
  /** @type {string[]} */
  const problems = [];
  /** @type {Map<string, Set<string>>} */
  const seen = new Map();
  for (const column of columns) {
    const parts = column.trim().split('.');
    if (parts.length !== 3) {
      problems.push(`not a schema.table.column line: "${column}"`);
      continue;
    }
    const [schema, table, name] = /** @type {[string, string, string]} */ (parts);
    const key = `${table}.${name}`;
    const registry = registries.get(schema);
    if (registry === undefined) {
      problems.push(`modules/${schema}/personal-data.yaml is missing; it must list ${key}`);
      continue;
    }
    if (!(key in registry.columns)) {
      problems.push(
        `modules/${schema}/personal-data.yaml does not list ${key}: say what erasure does to it`,
      );
    }
    let set = seen.get(schema);
    if (set === undefined) seen.set(schema, (set = new Set()));
    set.add(key);
  }
  for (const [schema, registry] of registries) {
    const present = seen.get(schema) ?? new Set();
    for (const key of Object.keys(registry.columns)) {
      if (!present.has(key)) {
        problems.push(
          `modules/${schema}/personal-data.yaml lists ${key}, which the database has no such column for (dropped, renamed, or not matched by lint/personal-data-columns.sql)`,
        );
      }
    }
  }
  return problems;
}
