import { type DynamicModule, Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { ModuleDatabase } from '../database/module-database.js';
import { UNIT_OF_WORK, type UnitOfWork } from '../database/unit-of-work.js';
import { IdempotencyCleanup } from './idempotency-cleanup.js';
import type { IdempotencyTables } from './idempotency-tables.js';
import { ModuleIdempotency } from './module-idempotency.js';

@Module({})
class ModuleIdempotencyModule {}

/**
 * Idempotency keys (architecture doc, "Idempotency"). `forRoot` goes once in AppModule and
 * WorkerModule, after EventsModule and JobsModule; the worker runs the daily cleanup.
 * `forModule('<schema>')` gives a module that owns a keyed operation its `ModuleIdempotency`
 * over its own `idempotency_keys` table.
 */
@Module({})
export class IdempotencyModule {
  static forRoot(): DynamicModule {
    return {
      module: IdempotencyModule,
      global: true,
      providers: [IdempotencyCleanup],
      exports: [IdempotencyCleanup],
    };
  }

  static forModule(schema: string): DynamicModule {
    return {
      module: ModuleIdempotencyModule,
      imports: [DatabaseModule.forModule(schema)],
      providers: [
        {
          provide: ModuleIdempotency,
          useFactory: (db: ModuleDatabase<IdempotencyTables>, uow: UnitOfWork) =>
            new ModuleIdempotency(db, uow),
          inject: [ModuleDatabase, UNIT_OF_WORK],
        },
      ],
      exports: [ModuleIdempotency],
    };
  }
}
