import { type DynamicModule, Module } from '@nestjs/common';
import { DiscoveryModule } from '@nestjs/core';
import { TransactionHost } from '@nestjs-cls/transactional';
import { CurrentContext } from '../context/work-context.js';
import { DatabaseModule } from '../database/database.module.js';
import { type DatabaseTransactionHost, ModuleDatabase } from '../database/module-database.js';
import { EVENTS_CONFIG, eventsConfig, type EventsOptions } from './config.js';
import { EventConsumers } from './event-consumers.js';
import { ModuleOutbox } from './module-outbox.js';
import type { OutboxTables } from './outbox-tables.js';
import { OutboxRelay } from './outbox-relay.js';
import { SubscriptionRegistry } from './subscription-registry.js';
import { TransientPublisher } from './transient-publisher.js';

@Module({})
class ModuleOutboxModule {}

/**
 * Events between modules (architecture doc, "Modules and boundaries"). `forRoot` goes once in
 * AppModule and WorkerModule, after JobsModule; the worker process runs the relay and the
 * consumers. `forModule('<schema>')` gives a business module its outbox.
 */
@Module({})
export class EventsModule {
  static forRoot(options: EventsOptions): DynamicModule {
    return {
      module: EventsModule,
      global: true,
      imports: [DiscoveryModule],
      providers: [
        { provide: EVENTS_CONFIG, useValue: eventsConfig(options) },
        SubscriptionRegistry,
        OutboxRelay,
        EventConsumers,
        TransientPublisher,
      ],
      exports: [
        EVENTS_CONFIG,
        SubscriptionRegistry,
        OutboxRelay,
        EventConsumers,
        TransientPublisher,
      ],
    };
  }

  static forModule(schema: string): DynamicModule {
    return {
      module: ModuleOutboxModule,
      imports: [DatabaseModule.forModule(schema)],
      providers: [
        {
          provide: ModuleOutbox,
          useFactory: (
            db: ModuleDatabase<OutboxTables>,
            host: DatabaseTransactionHost,
            context: CurrentContext,
          ) => new ModuleOutbox(db, host, context),
          inject: [ModuleDatabase, TransactionHost, CurrentContext],
        },
      ],
      exports: [ModuleOutbox],
    };
  }
}
