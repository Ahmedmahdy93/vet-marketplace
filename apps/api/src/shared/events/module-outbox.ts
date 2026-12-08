import type { TransactionHost } from '@nestjs-cls/transactional';
import type { TransactionalAdapterKysely } from '@nestjs-cls/transactional-adapter-kysely';
import { CurrentContext } from '../context/work-context.js';
import { ModuleDatabase } from '../database/module-database.js';
import { uuidv7 } from '../ids/uuidv7.js';
import { EVENT_TYPE_PATTERN, type EventActor } from './envelope.js';
import type { OutboxTables } from './outbox-tables.js';

export interface PublishInput<Payload extends Record<string, unknown>> {
  /** `<module>.<EventName>`; the module must be the publisher's own. */
  readonly type: string;
  /** Bump when the payload's shape changes in a way consumers must know about. Default 1. */
  readonly schemaVersion?: number;
  readonly aggregateType: string;
  readonly aggregateId: string;
  /** The aggregate's version after this change, so copies can order events of one aggregate. */
  readonly sequenceNumber: number;
  readonly payload: Payload;
  /** Default: the signed-in user of the request, or null when the system acts. */
  readonly actor?: EventActor | null;
}

/**
 * A module's outbox (architecture doc, "Modules and boundaries"): `publish` writes the event as a
 * row of the module's own `outbox_events` inside the unit of work's transaction, after the
 * aggregate's rows, so the event exists exactly when the change does. The relay in the worker
 * delivers it later. `EventsModule.forModule('<schema>')` provides one per module.
 */
export class ModuleOutbox {
  constructor(
    private readonly db: ModuleDatabase<OutboxTables>,
    private readonly host: TransactionHost<TransactionalAdapterKysely<unknown>>,
    private readonly context: CurrentContext,
  ) {}

  /** Returns the event id. Throws outside a transaction: an event without its change is a lie. */
  async publish<Payload extends Record<string, unknown>>(
    input: PublishInput<Payload>,
  ): Promise<string> {
    if (!this.host.isTransactionActive()) {
      throw new Error(`${input.type} must be published inside UnitOfWork.run()`);
    }
    if (!EVENT_TYPE_PATTERN.test(input.type) || !input.type.startsWith(`${this.db.schema}.`)) {
      throw new Error(
        `Event type ${input.type} is not an event of the ${this.db.schema} module: expected ${this.db.schema}.<EventName>`,
      );
    }
    const id = uuidv7();
    const actor = input.actor === undefined ? (this.context.actor() ?? null) : input.actor;
    await this.db.query
      .insertInto('outboxEvents')
      .values({
        id,
        eventType: input.type,
        schemaVersion: input.schemaVersion ?? 1,
        aggregateType: input.aggregateType,
        aggregateId: input.aggregateId,
        sequenceNumber: input.sequenceNumber,
        payload: JSON.stringify(input.payload),
        actor: actor === null ? null : JSON.stringify(actor),
        requestContext: JSON.stringify(this.context.get() ?? null),
      })
      .execute();
    return id;
  }
}
