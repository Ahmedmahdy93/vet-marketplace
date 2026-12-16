import { describe, expect, it } from 'vitest';
import type { Database } from './connection.js';
import { ReportingDatabase } from './reporting-database.js';
import { DatabaseUnavailableError } from './unit-of-work.js';

/** A driver error as node-postgres raises it: the SQLSTATE in `code`. */
function pgError(code: string): Error {
  return Object.assign(new Error(`failed with ${code}`), { code });
}

/** Stands in for Kysely: the reads under test only ask it for their schema. */
function database(): { db: Database; schemas: string[] } {
  const schemas: string[] = [];
  const db = {
    withSchema(schema: string) {
      schemas.push(schema);
      return { schema };
    },
  } as unknown as Database;
  return { db, schemas };
}

/** A read that fails with each error in turn, then answers. */
function failing(...errors: Error[]) {
  let calls = 0;
  const work = (): Promise<string> => {
    const error = errors[calls];
    calls += 1;
    return error === undefined ? Promise.resolve('rows') : Promise.reject(error);
  };
  return { work, calls: () => calls };
}

describe('ReportingDatabase', () => {
  it("reads on the module's own schema", async () => {
    const { db, schemas } = database();
    const reports = new ReportingDatabase<unknown>(db, 'analytics');
    await expect(reports.read((query) => Promise.resolve(query))).resolves.toEqual({
      schema: 'analytics',
    });
    expect(schemas).toEqual(['analytics']);
  });

  it('reads once more when the replica cancels the query for its recovery', async () => {
    const reports = new ReportingDatabase<unknown>(database().db, 'analytics');
    const read = failing(pgError('40001'));
    await expect(reports.read(read.work)).resolves.toBe('rows');
    expect(read.calls()).toBe(2);
  });

  it('answers 503 when the second read is cancelled too', async () => {
    const reports = new ReportingDatabase<unknown>(database().db, 'analytics');
    const read = failing(pgError('40001'), pgError('40001'));
    const error = await reports.read(read.work).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(DatabaseUnavailableError);
    expect(error).toMatchObject({
      code: 'common.service_unavailable',
      attempts: 2,
      sqlState: '40001',
    });
    expect(read.calls()).toBe(2);
  });

  it('answers 503 at once for a timeout or a database it cannot reach', async () => {
    const reports = new ReportingDatabase<unknown>(database().db, 'analytics');
    for (const cause of [pgError('57014'), pgError('ECONNREFUSED')]) {
      const read = failing(cause);
      await expect(reports.read(read.work)).rejects.toBeInstanceOf(DatabaseUnavailableError);
      expect(read.calls()).toBe(1);
    }
  });

  it('leaves any other error to the caller, unread again', async () => {
    const reports = new ReportingDatabase<unknown>(database().db, 'analytics');
    const read = failing(pgError('42P01'));
    await expect(reports.read(read.work)).rejects.toThrow('failed with 42P01');
    expect(read.calls()).toBe(1);
  });
});
