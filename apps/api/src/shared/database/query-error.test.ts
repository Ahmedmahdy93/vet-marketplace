import { describe, expect, it } from 'vitest';
import { classifyDatabaseError, sqlStateOf } from './database-errors.js';
import { DatabaseQueryError } from './query-error.js';

/** What node-postgres throws for a unique violation: the detail line holds the row's values. */
function uniqueViolation() {
  return Object.assign(
    new Error('duplicate key value violates unique constraint "users_email_key"'),
    {
      code: '23505',
      severity: 'ERROR',
      detail: 'Key (email)=(dina@clinic.example) already exists.',
      schema: 'identity',
      table: 'users',
      constraint: 'users_email_key',
      routine: '_bt_check_unique',
    },
  );
}

describe('DatabaseQueryError', () => {
  it('keeps the SQLSTATE, table and constraint and nothing that can hold a value', () => {
    const error = new DatabaseQueryError(uniqueViolation(), false);
    expect(error.message).toBe('PostgreSQL 23505 on identity.users, constraint users_email_key');
    expect(error).toMatchObject({
      name: 'DatabaseQueryError',
      code: '23505',
      sqlState: '23505',
      schema: 'identity',
      table: 'users',
      constraint: 'users_email_key',
      column: undefined,
    });
    expect(error).not.toHaveProperty('detail');
    expect(error.cause).toBeUndefined();
    expect(JSON.stringify(error)).not.toContain('dina');
  });

  it('keeps the driver error as its cause outside production', () => {
    const driverError = uniqueViolation();
    const error = new DatabaseQueryError(driverError, true);
    expect(error.cause).toBe(driverError);
  });

  it('still classifies like the driver error it replaces', () => {
    const serialization = Object.assign(new Error('could not serialize access'), { code: '40001' });
    expect(sqlStateOf(new DatabaseQueryError(serialization as never, false))).toBe('40001');
    expect(classifyDatabaseError(new DatabaseQueryError(serialization as never, false))).toBe(
      'rerun',
    );
    expect(classifyDatabaseError(new DatabaseQueryError(uniqueViolation() as never, false))).toBe(
      'other',
    );
  });
});
