export {
  type ConnectionRole,
  type DatabaseConfig,
  databaseConfig,
  reportingDatabaseConfig,
} from './config.js';
export { DATABASE, type Database } from './connection.js';
export {
  classifyDatabaseError,
  type DatabaseErrorKind,
  RERUN_SQL_STATES,
  sqlStateOf,
} from './database-errors.js';
export { DatabaseModule, type DatabaseModuleOptions } from './database.module.js';
export { type DatabaseTransactionHost, ModuleDatabase } from './module-database.js';
export { isModuleSchema, MODULE_SCHEMAS, type ModuleSchema } from './module-schemas.js';
export { DatabaseQueryError } from './query-error.js';
export { REPORTING_DATABASE, ReportingDatabase } from './reporting-database.js';
export {
  DEFAULT_RETRY_POLICY,
  RETRY_POLICY,
  type RetryPolicy,
  TransactionalUnitOfWork,
} from './transactional-unit-of-work.js';
export {
  DatabaseUnavailableError,
  RETRY_AFTER_SECONDS,
  type TransactionIsolation,
  UNIT_OF_WORK,
  type UnitOfWork,
  type UnitOfWorkOptions,
} from './unit-of-work.js';
