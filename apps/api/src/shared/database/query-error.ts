import type { CompiledQuery, DatabaseConnection, Driver, QueryResult } from 'kysely';
import { PostgresDialect, type PostgresDialectConfig } from 'kysely';

const SQL_STATE = /^[0-9A-Z]{5}$/;

/** What node-postgres attaches to a PostgreSQL error (see pg-protocol's DatabaseError). */
interface DriverError extends Error {
  code: string;
  schema?: string | undefined;
  table?: string | undefined;
  column?: string | undefined;
  constraint?: string | undefined;
}

function isDriverError(error: unknown): error is DriverError {
  return (
    error instanceof Error &&
    'code' in error &&
    typeof error.code === 'string' &&
    SQL_STATE.test(error.code)
  );
}

/**
 * A failed query as the log and Sentry may see it: the SQLSTATE, the constraint and the table,
 * never the SQL text, row values or PostgreSQL's detail line, which can hold a buyer's email or a
 * whole row (see "Logging and alerts" in the architecture doc). `code` repeats the SQLSTATE the
 * way node-postgres sets it, so error classification reads both alike.
 */
export class DatabaseQueryError extends Error {
  override readonly name = 'DatabaseQueryError';
  readonly code: string;
  readonly sqlState: string;
  readonly schema: string | undefined;
  readonly table: string | undefined;
  readonly column: string | undefined;
  readonly constraint: string | undefined;

  constructor(driverError: DriverError, keepCause: boolean) {
    const { code, schema, table, column, constraint } = driverError;
    super(
      `PostgreSQL ${code}` +
        (table === undefined ? '' : ` on ${schema === undefined ? '' : `${schema}.`}${table}`) +
        (column === undefined ? '' : `, column ${column}`) +
        (constraint === undefined ? '' : `, constraint ${constraint}`),
    );
    this.code = code;
    this.sqlState = code;
    this.schema = schema;
    this.table = table;
    this.column = column;
    this.constraint = constraint;
    // Outside production the driver's error stays attached, so a developer sees the full message.
    if (keepCause) this.cause = driverError;
  }
}

function safe(error: unknown, keepCause: boolean): unknown {
  return isDriverError(error) ? new DatabaseQueryError(error, keepCause) : error;
}

class SafeErrorsConnection implements DatabaseConnection {
  constructor(
    readonly inner: DatabaseConnection,
    private readonly keepCause: boolean,
  ) {}

  async executeQuery<R>(compiledQuery: CompiledQuery): Promise<QueryResult<R>> {
    try {
      return await this.inner.executeQuery<R>(compiledQuery);
    } catch (error) {
      throw safe(error, this.keepCause);
    }
  }

  async *streamQuery<R>(
    compiledQuery: CompiledQuery,
    chunkSize: number,
  ): AsyncIterableIterator<QueryResult<R>> {
    try {
      yield* this.inner.streamQuery<R>(compiledQuery, chunkSize);
    } catch (error) {
      throw safe(error, this.keepCause);
    }
  }
}

/**
 * Wraps the PostgreSQL driver so every query, including BEGIN, COMMIT and ROLLBACK, throws a
 * DatabaseQueryError instead of the driver's own error. Socket errors pass through unchanged.
 */
class SafeErrorsDriver implements Driver {
  constructor(
    private readonly inner: Driver,
    private readonly keepCause: boolean,
  ) {}

  init(): Promise<void> {
    return this.inner.init();
  }

  async acquireConnection(): Promise<DatabaseConnection> {
    return new SafeErrorsConnection(await this.inner.acquireConnection(), this.keepCause);
  }

  // Transaction commands run through the wrapped connection's executeQuery, so they are covered.
  beginTransaction(
    connection: DatabaseConnection,
    settings: Parameters<Driver['beginTransaction']>[1],
  ): Promise<void> {
    return this.inner.beginTransaction(connection, settings);
  }

  commitTransaction(connection: DatabaseConnection): Promise<void> {
    return this.inner.commitTransaction(connection);
  }

  rollbackTransaction(connection: DatabaseConnection): Promise<void> {
    return this.inner.rollbackTransaction(connection);
  }

  savepoint(
    connection: DatabaseConnection,
    name: string,
    compileQuery: Parameters<NonNullable<Driver['savepoint']>>[2],
  ): Promise<void> {
    return this.inner.savepoint?.(connection, name, compileQuery) ?? Promise.resolve();
  }

  rollbackToSavepoint(
    connection: DatabaseConnection,
    name: string,
    compileQuery: Parameters<NonNullable<Driver['rollbackToSavepoint']>>[2],
  ): Promise<void> {
    return this.inner.rollbackToSavepoint?.(connection, name, compileQuery) ?? Promise.resolve();
  }

  releaseSavepoint(
    connection: DatabaseConnection,
    name: string,
    compileQuery: Parameters<NonNullable<Driver['releaseSavepoint']>>[2],
  ): Promise<void> {
    return this.inner.releaseSavepoint?.(connection, name, compileQuery) ?? Promise.resolve();
  }

  releaseConnection(connection: DatabaseConnection): Promise<void> {
    const inner = connection instanceof SafeErrorsConnection ? connection.inner : connection;
    return this.inner.releaseConnection(inner);
  }

  destroy(): Promise<void> {
    return this.inner.destroy();
  }
}

/** The PostgreSQL dialect with DatabaseQueryError in place of driver errors. */
export class SafePostgresDialect extends PostgresDialect {
  constructor(
    config: PostgresDialectConfig,
    private readonly keepCause: boolean,
  ) {
    super(config);
  }

  override createDriver(): Driver {
    return new SafeErrorsDriver(super.createDriver(), this.keepCause);
  }
}
