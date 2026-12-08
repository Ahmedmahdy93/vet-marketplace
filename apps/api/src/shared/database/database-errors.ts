/**
 * How a failed query is treated (see "Concurrency and consistency" in the architecture doc).
 * - `rerun`: the transaction lost a race; the same work succeeds on a fresh try.
 * - `unavailable`: the database is down, full or too slow; the request gets 503 at once.
 * - `other`: a real error, such as a constraint violation, for the caller to handle.
 */
export type DatabaseErrorKind = 'rerun' | 'unavailable' | 'other';

/** SQLSTATE codes that mean "run the whole transaction again". */
export const RERUN_SQL_STATES: ReadonlySet<string> = new Set([
  '40001', // serialization_failure
  '40P01', // deadlock_detected
  '55P03', // lock_not_available: lock_timeout passed
]);

/** SQLSTATE codes that mean the database cannot serve this request now. */
const UNAVAILABLE_SQL_STATES: ReadonlySet<string> = new Set([
  '57014', // query_canceled: statement_timeout passed
  '57P01', // admin_shutdown
  '57P02', // crash_shutdown
  '57P03', // cannot_connect_now
]);

/** SQLSTATE classes: connection exception, insufficient resources (such as too many connections). */
const UNAVAILABLE_SQL_CLASSES: readonly string[] = ['08', '53'];

/** Socket errors from node-postgres when PostgreSQL cannot be reached. */
const UNAVAILABLE_SOCKET_CODES: ReadonlySet<string> = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EPIPE',
]);

/** node-postgres errors that carry no code. */
const UNAVAILABLE_MESSAGES: readonly string[] = [
  'timeout exceeded when trying to connect',
  'Connection terminated',
];

const SQL_STATE = /^[0-9A-Z]{5}$/;

function codeOf(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined;
  const { code } = error;
  return typeof code === 'string' ? code : undefined;
}

/** The SQLSTATE of a PostgreSQL error (node-postgres puts it in `code`), or undefined for any other error. */
export function sqlStateOf(error: unknown): string | undefined {
  const code = codeOf(error);
  return code !== undefined && SQL_STATE.test(code) ? code : undefined;
}

export function classifyDatabaseError(error: unknown): DatabaseErrorKind {
  const sqlState = sqlStateOf(error);
  if (sqlState !== undefined) {
    if (RERUN_SQL_STATES.has(sqlState)) return 'rerun';
    if (
      UNAVAILABLE_SQL_STATES.has(sqlState) ||
      UNAVAILABLE_SQL_CLASSES.includes(sqlState.slice(0, 2))
    ) {
      return 'unavailable';
    }
    return 'other';
  }
  const code = codeOf(error);
  if (code !== undefined && UNAVAILABLE_SOCKET_CODES.has(code)) return 'unavailable';
  if (error instanceof Error && UNAVAILABLE_MESSAGES.some((text) => error.message.includes(text))) {
    return 'unavailable';
  }
  return 'other';
}
