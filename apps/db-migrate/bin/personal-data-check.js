#!/usr/bin/env node
// @ts-check
/**
 * Checks the personal-data registry against the migrated database (architecture doc, "Data
 * protection"). Feed it the output of lint/personal-data-columns.sql, one `schema.table.column`
 * a line:
 *
 *   psql -At -f apps/db-migrate/lint/personal-data-columns.sql | node apps/db-migrate/bin/personal-data-check.js
 *
 * Exit code 1 when a module's personal-data.yaml leaves a column out, lists one the database
 * has not, or is malformed.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { load } from 'js-yaml';
import { checkPersonalData, validateRegistry } from '../lint/personal-data.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Every module's registry, parsed and validated. Modules without the file are left out. */
export function loadRegistries() {
  /** @type {string[]} */
  const problems = [];
  /** @type {Map<string, import('../lint/personal-data.js').Registry>} */
  const registries = new Map();
  const modulesDir = path.join(ROOT, 'modules');
  for (const module of readdirSync(modulesDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort()) {
    const file = path.join(modulesDir, module, 'personal-data.yaml');
    if (!existsSync(file)) continue;
    const { problems: found, registry } = validateRegistry(
      module,
      load(readFileSync(file, 'utf8')),
    );
    problems.push(...found);
    if (registry !== undefined) registries.set(module, registry);
  }
  return { problems, registries };
}

const columns = readFileSync(0, 'utf8')
  .split('\n')
  .map((line) => line.trim())
  .filter((line) => line !== '');
const loaded = loadRegistries();
const problems = [
  ...loaded.problems,
  ...checkPersonalData({ columns, registries: loaded.registries }),
];
if (problems.length > 0) {
  for (const problem of problems) console.error(problem);
  console.error(
    `\n${String(problems.length)} personal-data registry problem(s). Each column whose name suggests personal data needs a line in its module's personal-data.yaml saying what erasure does to it.`,
  );
  process.exit(1);
}
console.log(
  `Personal-data registry OK: ${String(columns.length)} column(s) in ${String(loaded.registries.size)} module(s)`,
);
