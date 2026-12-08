#!/usr/bin/env node
// @ts-check
/** Lints every changelog in this app. Exit code 1 on any problem. */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lintChangelogIndex, lintChangesetFile } from '../lint/changelog-lint.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MODULES = readFileSync(path.join(ROOT, 'modules', 'ORDER'), 'utf8')
  .trim()
  .split('\n');
const SCHEMAS = [...MODULES, 'shared', 'public'];

/** @type {import('../lint/changelog-lint.js').Problem[]} */
const problems = [];

/** @param {string} module @param {string} dir */
function lintDir(module, dir) {
  const changes = path.join(dir, 'changes');
  const files = readdirSync(changes).filter((f) => !f.startsWith('.'));
  problems.push(
    ...lintChangelogIndex({
      module,
      changelogText: readFileSync(path.join(dir, 'changelog.yaml'), 'utf8'),
      files,
    }),
  );
  for (const fileName of files) {
    const text = readFileSync(path.join(changes, fileName), 'utf8');
    problems.push(...lintChangesetFile({ module, fileName, text, schemas: SCHEMAS }));
  }
}

lintDir('bootstrap', path.join(ROOT, 'bootstrap'));
const moduleDirs = readdirSync(path.join(ROOT, 'modules'), { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();
if (moduleDirs.join() !== [...MODULES].sort().join()) {
  problems.push({
    file: 'modules/ORDER',
    line: 0,
    message: `modules/ORDER must name exactly the folders in modules/: ${moduleDirs.join(', ')}`,
  });
}
for (const module of MODULES) lintDir(module, path.join(ROOT, 'modules', module));

if (problems.length > 0) {
  for (const p of problems) {
    console.error(`${p.file}${p.line ? `:${String(p.line)}` : ''}: ${p.message}`);
  }
  console.error(`\n${String(problems.length)} changelog problem(s)`);
  process.exit(1);
}
console.log(`Changelogs OK: bootstrap and ${String(MODULES.length)} modules`);
