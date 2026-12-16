import { readFileSync } from 'node:fs';
import { z } from 'zod';

/** The process that opens the pool. Timeouts differ: see "Database connections" in the architecture doc. */
export type ConnectionRole = 'api' | 'worker';

/** The API and the worker always connect as the `app` role that the bootstrap changelog creates. */
export const APP_ROLE = 'app';

const Env = z.object({
  DB_HOST: z.string().min(1).default('localhost'),
  DB_PORT: z.coerce.number().int().min(1).max(65_535).default(5432),
  DB_NAME: z.string().min(1).default('vet'),
  DB_APP_PASSWORD: z.string().optional(),
  DB_POOL_MAX: z.coerce.number().int().min(1).max(200).default(10),
  /** A CA bundle (the Amazon RDS one on AWS): set, every connection uses TLS and verifies the server. */
  DB_SSL_CA_FILE: z.string().min(1).optional(),
});

/** Where reports read: the read replica in production; unset, the same server as everything else. */
const ReportingEnv = z.object({
  DB_REPORTING_HOST: z.string().min(1).optional(),
  DB_REPORTING_PORT: z.coerce.number().int().min(1).max(65_535).optional(),
  DB_REPORTING_POOL_MAX: z.coerce.number().int().min(1).max(50).default(5),
});

export interface DatabaseConfig {
  readonly host: string;
  readonly port: number;
  readonly database: string;
  readonly user: string;
  readonly password: string | undefined;
  readonly poolMax: number;
  /** The certificate authority to verify the server with; undefined means no TLS (local). */
  readonly tls: { readonly ca: string } | undefined;
  /**
   * Shows in pg_stat_activity, so a slow query can be traced to the API or the worker, and to its
   * reports (`api-reports`).
   */
  readonly applicationName: string;
  /** A query that runs longer is cancelled (SQLSTATE 57014) and the request gets 503. */
  readonly statementTimeoutMs: number;
  /** Waiting longer for a row or table lock fails with 55P03, which the unit of work reruns. */
  readonly lockTimeoutMs: number;
  /** A transaction left idle this long is closed, so a hung request cannot keep its locks. */
  readonly idleInTransactionTimeoutMs: number;
  /**
   * Whether a DatabaseQueryError keeps the driver's error as its `cause`. Off in production, where
   * PostgreSQL's detail line (which can hold a whole row) must never reach a log or Sentry.
   */
  readonly keepDriverErrors: boolean;
}

type Timeouts = Pick<
  DatabaseConfig,
  'statementTimeoutMs' | 'lockTimeoutMs' | 'idleInTransactionTimeoutMs'
>;

const TIMEOUTS: Record<ConnectionRole, Timeouts> = {
  api: { statementTimeoutMs: 5_000, lockTimeoutMs: 2_000, idleInTransactionTimeoutMs: 10_000 },
  // Settlement runs and imports take longer than one request may.
  worker: { statementTimeoutMs: 60_000, lockTimeoutMs: 2_000, idleInTransactionTimeoutMs: 10_000 },
};

/**
 * Reads DB_HOST, DB_PORT, DB_NAME, DB_APP_PASSWORD, DB_POOL_MAX and DB_SSL_CA_FILE: the same names
 * the migration runner uses, so one .env serves both.
 */
export function databaseConfig(
  role: ConnectionRole,
  env: NodeJS.ProcessEnv = process.env,
): DatabaseConfig {
  const parsed = Env.parse(env);
  return {
    host: parsed.DB_HOST,
    port: parsed.DB_PORT,
    database: parsed.DB_NAME,
    user: APP_ROLE,
    password: parsed.DB_APP_PASSWORD,
    poolMax: parsed.DB_POOL_MAX,
    tls: parsed.DB_SSL_CA_FILE === undefined ? undefined : { ca: caBundle(parsed.DB_SSL_CA_FILE) },
    applicationName: role,
    keepDriverErrors: env.NODE_ENV !== 'production',
    ...TIMEOUTS[role],
  };
}

/**
 * The connection store reports read through (architecture doc, "Analytics": the reports read the
 * replica in production). DB_REPORTING_HOST and DB_REPORTING_PORT name the replica; unset, reports
 * read DB_HOST like everything else (locally and in staging, which has no replica). Same role,
 * database, TLS and timeouts as the process's own connection; a small pool of its own
 * (DB_REPORTING_POOL_MAX, default 5), which opens nothing until a report is read.
 */
export function reportingDatabaseConfig(
  role: ConnectionRole,
  env: NodeJS.ProcessEnv = process.env,
): DatabaseConfig {
  const primary = databaseConfig(role, env);
  const reporting = ReportingEnv.parse(env);
  return {
    ...primary,
    host: reporting.DB_REPORTING_HOST ?? primary.host,
    port: reporting.DB_REPORTING_PORT ?? primary.port,
    poolMax: reporting.DB_REPORTING_POOL_MAX,
    applicationName: `${role}-reports`,
  };
}

function caBundle(file: string): string {
  try {
    return readFileSync(file, 'utf8');
  } catch (error) {
    throw new Error(`DB_SSL_CA_FILE: cannot read ${file}`, { cause: error });
  }
}
