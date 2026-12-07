import { CamelCasePlugin, Kysely } from 'kysely';
import pg from 'pg';
import type { DatabaseConfig } from './config.js';
import { SafePostgresDialect } from './query-error.js';

/** Injection token of the one Kysely instance. Modules never use it directly: they get a ModuleDatabase. */
export const DATABASE = Symbol('Database');

/**
 * The shared instance knows no tables. Each module sees its own schema through `ModuleDatabase<DB>`
 * with the types generated for it, so a query on another module's table does not compile.
 */
export type Database = Kysely<unknown>;

/**
 * One pool for the process. node-postgres returns `numeric` and `bigint` columns as strings and
 * nothing here changes that (lint bans `setTypeParser`): an amount reaches code as a DecimalString
 * and becomes Money, never a JavaScript number.
 */
export function createDatabase(config: DatabaseConfig): Database {
  const pool = new pg.Pool({
    host: config.host,
    port: config.port,
    database: config.database,
    user: config.user,
    password: config.password,
    max: config.poolMax,
    application_name: config.applicationName,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
    ...(config.tls === undefined ? {} : { ssl: { ca: config.tls.ca, rejectUnauthorized: true } }),
    // Sent with the startup packet, so no connection runs a query without these limits.
    options: [
      `-c statement_timeout=${String(config.statementTimeoutMs)}`,
      `-c lock_timeout=${String(config.lockTimeoutMs)}`,
      `-c idle_in_transaction_session_timeout=${String(config.idleInTransactionTimeoutMs)}`,
    ].join(' '),
  });
  return new Kysely<unknown>({
    // Query errors reach the log as DatabaseQueryError: SQLSTATE, constraint and table, no values.
    dialect: new SafePostgresDialect({ pool }, config.keepDriverErrors),
    // Tables and columns are snake_case in SQL and camelCase in code: `outbox_events.aggregate_id`
    // is `outboxEvents.aggregateId`. JSON values come back as stored.
    plugins: [new CamelCasePlugin({ maintainNestedObjectKeys: true })],
  });
}
