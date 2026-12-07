// @ts-check
import { describe, expect, it } from 'vitest';
import { lintChangelogIndex, lintChangesetFile } from './changelog-lint.js';

const schemas = ['identity', 'orders', 'catalog', 'shared', 'public'];
const fileName = '202612071710_outbox.sql';

/** @param {string} body @param {string} attrs */
function changeset(body, attrs = '') {
  return `--liquibase formatted sql logicalFilePath:orders/${fileName}

--changeset claude:202612071710-1${attrs}
--comment: test
${body}
--rollback DROP TABLE orders.things;
`;
}

/** @param {string} text */
const messages = (text) =>
  lintChangesetFile({ module: 'orders', fileName, text, schemas }).map((p) => p.message);

describe('changeset files', () => {
  it('accepts a well-formed changeset', () => {
    expect(messages(changeset('CREATE TABLE orders.things (id uuid PRIMARY KEY);'))).toEqual([]);
  });

  it('checks the file name, header and ids', () => {
    expect(
      lintChangesetFile({ module: 'orders', fileName: 'outbox.sql', text: '', schemas })[0]
        ?.message,
    ).toMatch(/File name/);
    const wrongHeader = changeset('SELECT 1;').replace('orders/', 'catalog/');
    expect(messages(wrongHeader)).toEqual([
      expect.stringMatching(/logicalFilePath must be orders/),
    ]);
    const wrongStamp = changeset('SELECT 1;').replace('202612071710-1', '202612079999-1');
    expect(messages(wrongStamp)).toEqual([expect.stringMatching(/file's timestamp/)]);
  });

  it('requires a comment and a rollback', () => {
    const noRollback = changeset('SELECT 1;').replace(/--rollback.*\n/, '');
    expect(messages(noRollback)).toEqual([expect.stringMatching(/--rollback/)]);
    const noComment = changeset('SELECT 1;').replace('--comment: test\n', '');
    expect(messages(noComment)).toEqual([expect.stringMatching(/--comment/)]);
  });

  it('allows "--rollback empty" only for idempotent data fixes', () => {
    const base = changeset("UPDATE orders.things SET name = 'x' WHERE name IS NULL;").replace(
      /--rollback.*\n/,
      '--rollback empty\n',
    );
    expect(messages(base)).toEqual([expect.stringMatching(/idempotent/)]);
    expect(messages(base.replace('--comment: test', '--comment: idempotent backfill'))).toEqual([]);
  });

  it('rejects contexts, labels and runOnChange', () => {
    expect(messages(changeset('SELECT 1;', ' context:prod'))).toEqual([
      expect.stringMatching(/context/),
    ]);
    expect(messages(changeset('SELECT 1;', ' runOnChange:true'))).toEqual([
      expect.stringMatching(/runOnChange/),
    ]);
  });

  it('keeps a module inside its own schema', () => {
    expect(messages(changeset('ALTER TABLE catalog.products ADD COLUMN x int;'))).toEqual([
      expect.stringMatching(/Touches schema "catalog"/),
    ]);
    expect(messages(changeset('CREATE TABLE orders.t (amount shared.money_amount);'))).toEqual([]);
    expect(messages(changeset('CREATE SCHEMA orders2;'))).toEqual([
      expect.stringMatching(/bootstrap/),
    ]);
  });

  it('lets bootstrap touch every schema', () => {
    const text = changeset('CREATE SCHEMA identity AUTHORIZATION migrator;').replace(
      'orders/',
      'bootstrap/',
    );
    expect(lintChangesetFile({ module: 'bootstrap', fileName, text, schemas })).toEqual([]);
  });

  it('enforces the concurrent index pattern on existing tables', () => {
    expect(messages(changeset('CREATE INDEX things_x_idx ON orders.things (x);'))).toEqual([
      expect.stringMatching(/CONCURRENTLY/),
    ]);
    const good = changeset(
      `SET lock_timeout = '10min';
DROP INDEX CONCURRENTLY IF EXISTS orders.things_x_idx;
CREATE INDEX CONCURRENTLY things_x_idx ON orders.things (x);
RESET lock_timeout;`,
      ' runInTransaction:false',
    );
    expect(messages(good)).toEqual([]);
    expect(messages(good.replace(' runInTransaction:false', ''))).toEqual([
      expect.stringMatching(/runInTransaction:false/),
    ]);
  });

  it('numbers changesets in order', () => {
    const two =
      changeset('SELECT 1;') +
      '\n--changeset claude:202612071710-3\n--comment: x\nSELECT 2;\n--rollback SELECT 0;\n';
    expect(messages(two)).toEqual([expect.stringMatching(/expected -2, got -3/)]);
  });
});

describe('changelog.yaml', () => {
  it('must list every file in name order', () => {
    const ok = lintChangelogIndex({
      module: 'orders',
      changelogText:
        'databaseChangeLog:\n  - include:\n      file: changes/a.sql\n      relativeToChangelogFile: true\n  - include:\n      file: changes/b.sql\n      relativeToChangelogFile: true\n',
      files: ['b.sql', 'a.sql'],
    });
    expect(ok).toEqual([]);
    const missing = lintChangelogIndex({
      module: 'orders',
      changelogText: 'databaseChangeLog: []\n',
      files: ['a.sql'],
    });
    expect(missing[0]?.message).toMatch(/must list every file/);
  });
});
