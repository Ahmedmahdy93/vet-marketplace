// @ts-check
/**
 * Checks every changelog against the rules in the architecture doc
 * (Database versioning and migrations). Pure functions, so they are easy to test;
 * `bin/lint.js` runs them over the repository.
 */

export const FILE_NAME = /^(\d{12})_([a-z][a-z0-9_]*)\.sql$/;
const HEADER = /^--liquibase formatted sql logicalFilePath:(\S+)\s*$/;
const CHANGESET = /^--changeset\s+([a-z][a-z0-9_.-]*):(\d{12})-(\d+)((?:\s+[a-zA-Z]+:\S+)*)\s*$/;
const ROLLBACK = /^--rollback(\s|$)/;
const ROLLBACK_EMPTY = /^--rollback\s+empty\s*$/;
const COMMENT = /^--comment:\s*(.*)$/;
const FORBIDDEN_ATTRIBUTES = ['context', 'contextFilter', 'labels', 'runOnChange', 'validCheckSum'];
const SCHEMA_REF = /\b([a-z_]+)\.(?:[a-z_][a-z0-9_]*)\b/g;

/**
 * @typedef {{ file: string, line: number, message: string }} Problem
 */

/**
 * Lints one formatted SQL changeset file.
 * @param {object} input
 * @param {string} input.module   the module name, or "bootstrap"
 * @param {string} input.fileName file name inside changes/
 * @param {string} input.text     file content
 * @param {string[]} input.schemas every schema name in the system, to catch cross-schema statements
 * @returns {Problem[]}
 */
export function lintChangesetFile({ module, fileName, text, schemas }) {
  /** @type {Problem[]} */
  const problems = [];
  const report = (/** @type {number} */ line, /** @type {string} */ message) => {
    problems.push({ file: `${module}/changes/${fileName}`, line, message });
  };

  const nameMatch = FILE_NAME.exec(fileName);
  if (!nameMatch) {
    report(0, 'File name must be <yyyymmddhhmm>_<snake_case_slug>.sql');
    return problems;
  }
  const stamp = nameMatch[1];
  const lines = text.split('\n');

  const header = HEADER.exec(lines[0] ?? '');
  if (!header) {
    report(1, 'First line must be "--liquibase formatted sql logicalFilePath:<module>/<file>"');
  } else if (header[1] !== `${module}/${fileName}`) {
    report(1, `logicalFilePath must be ${module}/${fileName}, got ${header[1]}`);
  }

  /** @type {{ line: number, n: number, body: string[], rollbacks: string[], comment: string | null, attrs: string }[]} */
  const changesets = [];
  lines.forEach((line, index) => {
    const cs = CHANGESET.exec(line);
    if (cs) {
      changesets.push({
        line: index + 1,
        n: Number(cs[3]),
        body: [],
        rollbacks: [],
        comment: null,
        attrs: cs[4] ?? '',
      });
      if (cs[2] !== stamp) {
        report(
          index + 1,
          `Changeset id must start with the file's timestamp ${stamp}, got ${cs[2]}`,
        );
      }
      return;
    }
    if (line.startsWith('--changeset')) {
      report(
        index + 1,
        'Changeset line must be "--changeset <author>:<yyyymmddhhmm>-<n>" with optional attributes',
      );
      return;
    }
    const current = changesets.at(-1);
    if (!current) {
      if (index > 0 && line.trim() !== '' && !line.startsWith('--')) {
        report(index + 1, 'SQL before the first --changeset line is ignored by Liquibase');
      }
      return;
    }
    if (ROLLBACK.test(line)) current.rollbacks.push(line);
    else if (COMMENT.test(line)) current.comment = line;
    else current.body.push(line);
  });

  if (changesets.length === 0) {
    report(1, 'No --changeset found');
  }

  changesets.forEach((cs, index) => {
    if (cs.n !== index + 1) {
      report(
        cs.line,
        `Changesets are numbered in order; expected -${String(index + 1)}, got -${String(cs.n)}`,
      );
    }
    if (!cs.comment) {
      report(cs.line, 'Every changeset needs a "--comment:" line saying what it changes and why');
    }
    for (const attr of FORBIDDEN_ATTRIBUTES) {
      if (new RegExp(`\\b${attr}:`).test(cs.attrs)) {
        report(
          cs.line,
          `${attr} is not used: every changeset runs in every environment, and fixes are new changesets`,
        );
      }
    }
    if (cs.rollbacks.length === 0) {
      report(
        cs.line,
        'Every changeset needs --rollback lines (or "--rollback empty" with the reason in its comment)',
      );
    } else if (cs.rollbacks.some((r) => ROLLBACK_EMPTY.test(r))) {
      if (!/idempotent/i.test(cs.comment ?? '')) {
        report(
          cs.line,
          '"--rollback empty" is allowed only for idempotent data fixes; say so in the comment',
        );
      }
    }

    const sql = cs.body.filter((l) => !l.trim().startsWith('--')).join('\n');
    const rollbackSql = cs.rollbacks.map((r) => r.replace(/^--rollback\s?/, '')).join('\n');

    if (module !== 'bootstrap') {
      for (const text of [sql, rollbackSql]) {
        for (const match of text.matchAll(SCHEMA_REF)) {
          const schema = match[1];
          if (schema !== module && schema !== 'shared' && schemas.includes(schema)) {
            report(
              cs.line,
              `Touches schema "${schema}"; a ${module} changeset may use only ${module}.* and shared.* types`,
            );
          }
        }
      }
      if (/\b(CREATE|DROP)\s+(ROLE|SCHEMA|EXTENSION)\b/i.test(sql)) {
        report(cs.line, 'Roles, schemas and extensions belong to the bootstrap changelog');
      }
    }

    const createsIndex = /\bCREATE\s+(UNIQUE\s+)?INDEX\b/i.test(sql);
    const concurrently = /\bCREATE\s+(UNIQUE\s+)?INDEX\s+CONCURRENTLY\b/i.test(sql);
    const createsTable = /\bCREATE\s+TABLE\b/i.test(sql);
    if (createsIndex && !createsTable && !concurrently) {
      report(
        cs.line,
        'An index on an existing table must be CREATE INDEX CONCURRENTLY in its own runInTransaction:false changeset',
      );
    }
    if (concurrently) {
      if (!/\brunInTransaction:false\b/.test(cs.attrs)) {
        report(cs.line, 'CREATE INDEX CONCURRENTLY needs runInTransaction:false on the changeset');
      }
      if (
        !/SET\s+lock_timeout/i.test(sql) ||
        !/DROP\s+INDEX\s+CONCURRENTLY\s+IF\s+EXISTS/i.test(sql)
      ) {
        report(
          cs.line,
          'Concurrent index pattern: SET lock_timeout, DROP INDEX CONCURRENTLY IF EXISTS, CREATE INDEX CONCURRENTLY, RESET lock_timeout',
        );
      }
      if (/CREATE\s+TABLE|ALTER\s+TABLE/i.test(sql)) {
        report(
          cs.line,
          'A concurrent index changeset holds nothing else, so a rerun after a failure is safe',
        );
      }
    }
    if (/\bIF\s+NOT\s+EXISTS\b/i.test(sql) && concurrently) {
      report(
        cs.line,
        'Do not use IF NOT EXISTS with CONCURRENTLY: it would keep an invalid index from a failed build',
      );
    }
  });

  return problems;
}

/**
 * Checks that changelog.yaml lists exactly the files in changes/, in name order.
 * @param {object} input
 * @param {string} input.module
 * @param {string} input.changelogText
 * @param {string[]} input.files names in changes/
 * @returns {Problem[]}
 */
export function lintChangelogIndex({ module, changelogText, files }) {
  /** @type {Problem[]} */
  const problems = [];
  const listed = [...changelogText.matchAll(/^\s+file:\s*changes\/(\S+)\s*$/gm)].map(
    (m) => m[1] ?? '',
  );
  const sorted = [...files].sort();
  const file = `${module}/changelog.yaml`;
  if (listed.join('\n') !== sorted.join('\n')) {
    problems.push({
      file,
      line: 0,
      message: `changelog.yaml must list every file in changes/ in name order.\n  listed: ${listed.join(', ') || '(none)'}\n  found:  ${sorted.join(', ') || '(none)'}`,
    });
  }
  if (/relativeToChangelogFile:\s*false/.test(changelogText)) {
    problems.push({ file, line: 0, message: 'Includes must be relativeToChangelogFile: true' });
  }
  return problems;
}
