import { type DynamicModule, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { ClsPluginTransactional, TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterKysely } from '@nestjs-cls/transactional-adapter-kysely';
import type { Request } from 'express';
import { ClsModule } from 'nestjs-cls';
import { isPlatform, WORK_CONTEXT, type WorkContext } from '../context/work-context.js';
import { contextOf } from '../http/request-context.js';
import { type ConnectionRole, databaseConfig, reportingDatabaseConfig } from './config.js';
import { createDatabase, DATABASE, type Database } from './connection.js';
import { type DatabaseTransactionHost, ModuleDatabase } from './module-database.js';
import { REPORTING_DATABASE, ReportingDatabase } from './reporting-database.js';
import {
  DEFAULT_RETRY_POLICY,
  RETRY_POLICY,
  type RetryPolicy,
  TransactionalUnitOfWork,
} from './transactional-unit-of-work.js';
import { UNIT_OF_WORK } from './unit-of-work.js';

export interface DatabaseModuleOptions {
  /** `api` or `worker`: sets the connection timeouts and the application_name in pg_stat_activity. */
  readonly connection: ConnectionRole;
  readonly retryPolicy?: RetryPolicy;
}

/** Owns the pool for the life of the process. */
@Module({})
class DatabaseConnectionModule implements OnApplicationShutdown {
  constructor(@Inject(DATABASE) private readonly database: Database) {}

  static forRoot(connection: ConnectionRole): DynamicModule {
    return {
      module: DatabaseConnectionModule,
      providers: [
        { provide: DATABASE, useFactory: () => createDatabase(databaseConfig(connection)) },
      ],
      exports: [DATABASE],
    };
  }

  async onApplicationShutdown(): Promise<void> {
    await this.database.destroy();
  }
}

/**
 * Owns the reporting pool (the read replica in production, else the same server) for the life of
 * the process. The pool opens no connection until a report is read, so the worker's costs nothing.
 */
@Module({})
class ReportingConnectionModule implements OnApplicationShutdown {
  constructor(@Inject(REPORTING_DATABASE) private readonly database: Database) {}

  static forRoot(connection: ConnectionRole): DynamicModule {
    return {
      module: ReportingConnectionModule,
      global: true,
      providers: [
        {
          provide: REPORTING_DATABASE,
          useFactory: () => createDatabase(reportingDatabaseConfig(connection)),
        },
      ],
      exports: [REPORTING_DATABASE],
    };
  }

  async onApplicationShutdown(): Promise<void> {
    await this.database.destroy();
  }
}

const MODULE_SCHEMA = Symbol('ModuleSchema');

@Module({})
class ModuleDatabaseModule {}

const REPORTS_SCHEMA = Symbol('ReportsSchema');

@Module({})
class ReportingDatabaseModule {}

/**
 * Database access for the modular monolith (see "Query layer" in the architecture doc): one pool,
 * one Kysely instance, one transaction context carried by nestjs-cls, and the UnitOfWork port.
 * `forRoot` goes once in AppModule and WorkerModule; `forModule` in each business module gives it
 * a ModuleDatabase of its own schema.
 */
@Module({})
export class DatabaseModule {
  static forRoot(options: DatabaseModuleOptions): DynamicModule {
    return {
      module: DatabaseModule,
      global: true,
      imports: [
        ClsModule.forRoot({
          global: true,
          // Every HTTP request gets a context whose id is the request id; the worker opens one per job.
          middleware: {
            mount: true,
            generateId: true,
            idGenerator: (req: Request) => contextOf(req).requestId,
            setup: (cls, req: Request) => {
              const { requestId, language } = contextOf(req);
              const platform = req.header('x-platform')?.toLowerCase();
              const appVersion = req.header('x-app-version')?.slice(0, 32);
              const context: WorkContext = {
                requestId,
                language,
                ...(platform !== undefined && isPlatform(platform) ? { platform } : {}),
                ...(appVersion !== undefined && appVersion !== '' ? { appVersion } : {}),
              };
              cls.set(WORK_CONTEXT, context);
            },
          },
          plugins: [
            new ClsPluginTransactional({
              imports: [DatabaseConnectionModule.forRoot(options.connection)],
              adapter: new TransactionalAdapterKysely({ kyselyInstanceToken: DATABASE }),
            }),
          ],
        }),
        ReportingConnectionModule.forRoot(options.connection),
      ],
      providers: [
        { provide: RETRY_POLICY, useValue: options.retryPolicy ?? DEFAULT_RETRY_POLICY },
        { provide: UNIT_OF_WORK, useClass: TransactionalUnitOfWork },
      ],
      exports: [UNIT_OF_WORK],
    };
  }

  /** The module's typed handle. `schema` is the module's folder and schema name. */
  static forModule(schema: string): DynamicModule {
    return {
      module: ModuleDatabaseModule,
      providers: [
        // The schema is a provider of its own, so each module's dynamic module has distinct metadata.
        { provide: MODULE_SCHEMA, useValue: schema },
        {
          provide: ModuleDatabase,
          useFactory: (host: DatabaseTransactionHost, name: string) =>
            new ModuleDatabase(host, name),
          inject: [TransactionHost, MODULE_SCHEMA],
        },
      ],
      exports: [ModuleDatabase],
    };
  }

  /**
   * The module's read-only handle on the reporting connection, for reports over its own schema:
   * the replica in production. Reads there may lag the primary by a moment; never write through it.
   */
  static forReports(schema: string): DynamicModule {
    return {
      module: ReportingDatabaseModule,
      providers: [
        { provide: REPORTS_SCHEMA, useValue: schema },
        {
          provide: ReportingDatabase,
          useFactory: (database: Database, name: string) => new ReportingDatabase(database, name),
          inject: [REPORTING_DATABASE, REPORTS_SCHEMA],
        },
      ],
      exports: [ReportingDatabase],
    };
  }
}
