import type { FirstTouch } from '@vet/analytics-events';
import { sql } from 'kysely';
import type { ModuleDatabase } from '../../../shared/database/module-database.js';
import type {
  BrowsingRepository,
  RetryRule,
  SinkRepository,
  SinkStatus,
  UserRegistration,
} from '../application/ports.js';
import type { FlushResult, SearchCount, ViewBatch } from '../domain/browsing.js';
import type { PendingSinkEvent, SinkCapture, SinkDeletion, SkipReason } from '../domain/sink.js';
import type { DB } from './database.types.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

export class KyselyBrowsingRepository implements BrowsingRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async applyViewFlush(batch: ViewBatch): Promise<FlushResult | undefined> {
    const entries = [...batch.views].filter(
      ([productId, views]) => UUID.test(productId) && views > 0,
    );
    const ids = entries.map(([productId]) => productId);
    const known =
      ids.length === 0
        ? new Set<string>()
        : new Set(
            // CamelCasePlugin renames the result's columns of raw queries too.
            (
              await sql<{ productId: string }>`
                select product_id from analytics.products where product_id = any(${ids}::uuid[])
              `.execute(this.db.query)
            ).rows.map((row) => row.productId),
          );
    const counted = entries.filter(([productId]) => known.has(productId));
    const views = counted.reduce((sum, [, count]) => sum + count, 0);
    const allViews = [...batch.views.values()].reduce((sum, count) => sum + Math.max(count, 0), 0);
    const flush = await this.db.query
      .insertInto('viewFlushes')
      .values({
        flushId: batch.flushId,
        day: batch.day,
        products: counted.length,
        views,
        droppedViews: allViews - views,
      })
      .onConflict((oc) => oc.column('flushId').doNothing())
      .returning('flushId')
      .executeTakeFirst();
    if (flush === undefined) return undefined;
    if (counted.length > 0) {
      await sql`
        insert into analytics.product_view_counts (day, product_id, views)
        select ${batch.day}::date, counted.product_id, counted.views
        from unnest(${counted.map(([productId]) => productId)}::uuid[],
                    ${counted.map(([, count]) => String(count))}::bigint[]) as counted(product_id, views)
        on conflict (day, product_id) do update set views = product_view_counts.views + excluded.views
      `.execute(this.db.query);
    }
    return { products: counted.length, views, droppedViews: allViews - views };
  }

  async countSearch(search: SearchCount): Promise<void> {
    const zero = search.zeroResults ? 1 : 0;
    await this.db.query
      .insertInto('searchTermCounts')
      .values({
        day: search.day,
        languageCode: search.languageCode,
        term: search.term,
        searches: 1,
        zeroResultSearches: zero,
      })
      .onConflict((oc) =>
        oc.columns(['day', 'languageCode', 'term']).doUpdateSet({
          searches: sql<number>`search_term_counts.searches + 1`,
          zeroResultSearches: sql<number>`search_term_counts.zero_result_searches + ${zero}`,
        }),
      )
      .execute();
  }

  async insertUserFirstTouch(userId: string, touch: FirstTouch, registeredAt: Date): Promise<void> {
    await this.db.query
      .insertInto('userFirstTouch')
      .values({
        userId,
        source: touch.source,
        medium: touch.medium,
        campaign: touch.campaign,
        referrerDomain: touch.referrerDomain,
        registeredAt,
      })
      .onConflict((oc) => oc.column('userId').doNothing())
      .execute();
  }

  async deleteUserFirstTouch(userId: string): Promise<void> {
    await this.db.query.deleteFrom('userFirstTouch').where('userId', '=', userId).execute();
  }

  async copyFirstTouchToOrganization(
    organizationId: string,
    ownerUserId: string,
    createdAt: Date,
  ): Promise<boolean> {
    const result = await this.db.query
      .insertInto('organizationFirstTouch')
      .columns(['organizationId', 'source', 'medium', 'campaign', 'referrerDomain', 'createdAt'])
      .expression((eb) =>
        eb
          .selectFrom('userFirstTouch')
          .select([
            sql<string>`${organizationId}::uuid`.as('organizationId'),
            'source',
            'medium',
            'campaign',
            'referrerDomain',
            sql<Date>`${createdAt}::timestamptz`.as('createdAt'),
          ])
          .where('userId', '=', ownerUserId),
      )
      .onConflict((oc) => oc.column('organizationId').doNothing())
      .executeTakeFirst();
    return Number(result.numInsertedOrUpdatedRows ?? 0) > 0;
  }

  async noteRegistered(userId: string, registeredAt: Date): Promise<UserRegistration> {
    return this.db.query
      .insertInto('userRegistrations')
      .values({ userId, registeredAt })
      .onConflict((oc) =>
        oc.column('userId').doUpdateSet({
          registeredAt: sql<Date>`coalesce(user_registrations.registered_at, excluded.registered_at)`,
        }),
      )
      .returning(['registeredAt', 'erasedAt'])
      .executeTakeFirstOrThrow();
  }

  async noteErased(userId: string, erasedAt: Date): Promise<void> {
    await this.db.query
      .insertInto('userRegistrations')
      .values({ userId, erasedAt })
      .onConflict((oc) =>
        oc.column('userId').doUpdateSet({
          erasedAt: sql<Date>`coalesce(user_registrations.erased_at, excluded.erased_at)`,
        }),
      )
      .execute();
  }

  async registrationOf(userId: string): Promise<UserRegistration | undefined> {
    return this.db.query
      .selectFrom('userRegistrations')
      .select(['registeredAt', 'erasedAt'])
      .where('userId', '=', userId)
      .executeTakeFirst();
  }

  async waitForOwner(organizationId: string, ownerUserId: string, createdAt: Date): Promise<void> {
    await this.db.query
      .insertInto('organizationFirstTouchWaits')
      .values({ organizationId, ownerUserId, createdAt })
      .onConflict((oc) => oc.column('organizationId').doNothing())
      .execute();
  }

  async settleWaitsOf(userId: string): Promise<number> {
    const copied = await this.db.query
      .insertInto('organizationFirstTouch')
      .columns(['organizationId', 'source', 'medium', 'campaign', 'referrerDomain', 'createdAt'])
      .expression((eb) =>
        eb
          .selectFrom('organizationFirstTouchWaits as wait')
          .innerJoin('userFirstTouch as touch', 'touch.userId', 'wait.ownerUserId')
          .select([
            'wait.organizationId',
            'touch.source',
            'touch.medium',
            'touch.campaign',
            'touch.referrerDomain',
            'wait.createdAt',
          ])
          .where('wait.ownerUserId', '=', userId),
      )
      .onConflict((oc) => oc.column('organizationId').doNothing())
      .executeTakeFirst();
    await this.db.query
      .deleteFrom('organizationFirstTouchWaits')
      .where('ownerUserId', '=', userId)
      .execute();
    return Number(copied.numInsertedOrUpdatedRows ?? 0);
  }

  async stripFirstTouch(userId: string): Promise<void> {
    await sql`
      update analytics.domain_events
         set payload = payload - 'firstTouch'
       where event_type = 'identity.UserRegistered'
         and aggregate_id = ${userId}
         and payload ? 'firstTouch'
    `.execute(this.db.query);
  }

  async deleteProcessedBefore(cutoff: Date, limit: number): Promise<number> {
    const result = await sql`
      delete from analytics.processed_events
      where (event_id, consumer) in (
        select event_id, consumer from analytics.processed_events
        where processed_at < ${cutoff}
        limit ${limit}
      )
    `.execute(this.db.query);
    return Number(result.numAffectedRows ?? 0);
  }

  async deleteFlushesBefore(cutoff: Date): Promise<number> {
    const result = await this.db.query
      .deleteFrom('viewFlushes')
      .where('flushedAt', '<', cutoff)
      .executeTakeFirst();
    return Number(result.numDeletedRows);
  }
}

export class KyselySinkRepository implements SinkRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async queueCapture(capture: SinkCapture): Promise<void> {
    const erased = await this.isErased(capture.distinctId);
    await this.db.query
      .insertInto('sinkEvents')
      .values({
        eventId: capture.eventId,
        kind: 'capture',
        posthogEvent: capture.event,
        distinctId: capture.distinctId,
        properties: JSON.stringify(capture.properties),
        occurredAt: capture.occurredAt,
        ...(erased
          ? { status: 'skipped', skipReason: 'erased', finishedAt: sql<Date>`now()` }
          : {}),
      })
      .onConflict((oc) => oc.column('eventId').doNothing())
      .execute();
  }

  async isErased(userId: string): Promise<boolean> {
    const row = await this.db.query
      .selectFrom('userRegistrations')
      .select('erasedAt')
      .where('userId', '=', userId)
      .executeTakeFirst();
    return row?.erasedAt != null;
  }

  async queueDeletion(deletion: SinkDeletion): Promise<void> {
    await this.db.query
      .insertInto('sinkEvents')
      .values({
        eventId: deletion.eventId,
        kind: 'delete_person',
        posthogEvent: null,
        distinctId: deletion.distinctId,
        occurredAt: deletion.occurredAt,
      })
      .onConflict((oc) => oc.column('eventId').doNothing())
      .execute();
  }

  async skipPendingOf(distinctId: string, reason: SkipReason): Promise<number> {
    const result = await this.db.query
      .updateTable('sinkEvents')
      .set({ status: 'skipped', skipReason: reason, finishedAt: sql<Date>`now()` })
      .where('distinctId', '=', distinctId)
      .where('status', '=', 'pending')
      .where('kind', '=', 'capture')
      .executeTakeFirst();
    return Number(result.numUpdatedRows);
  }

  async due(limit: number): Promise<readonly PendingSinkEvent[]> {
    const rows = await this.db.query
      .selectFrom('sinkEvents')
      .select([
        'eventId',
        'kind',
        'posthogEvent',
        'distinctId',
        'properties',
        'occurredAt',
        'attempts',
      ])
      .where('status', '=', 'pending')
      .where((eb) =>
        eb.or([eb('nextAttemptAt', 'is', null), eb('nextAttemptAt', '<=', sql<Date>`now()`)]),
      )
      .orderBy('occurredAt')
      .orderBy('eventId')
      .limit(limit)
      .execute();
    return rows.map((row): PendingSinkEvent => {
      const common = {
        eventId: row.eventId,
        distinctId: row.distinctId,
        occurredAt: row.occurredAt,
        attempts: row.attempts,
      };
      if (row.kind === 'delete_person' || row.posthogEvent === null) {
        return { kind: 'delete_person', ...common };
      }
      return {
        kind: 'capture',
        ...common,
        // Written by queueCapture from the typed catalog; PostHog takes the names as they are.
        event: row.posthogEvent as SinkCapture['event'],
        properties: row.properties as unknown as SinkCapture['properties'],
      };
    });
  }

  async markSent(eventId: string): Promise<void> {
    await this.finish(eventId, { status: 'sent' });
  }

  async markSkipped(eventId: string, reason: SkipReason): Promise<void> {
    await this.finish(eventId, { status: 'skipped', skipReason: reason });
  }

  async markFailed(eventId: string, error: string): Promise<void> {
    await this.finish(eventId, { status: 'failed', lastError: error });
  }

  async recordFailure(eventId: string, error: string, retry: RetryRule): Promise<number> {
    const row = await this.db.query
      .updateTable('sinkEvents')
      .set({
        attempts: sql<number>`attempts + 1`,
        lastError: error,
        // The wait doubles with every failed try before this one: 5 s, 10 s, ... up to the cap.
        nextAttemptAt: sql<Date>`now() + least(${retry.baseSeconds} * power(2, least(attempts, 20)), ${retry.capSeconds}) * interval '1 second'`,
      })
      .where('eventId', '=', eventId)
      .where('status', '=', 'pending')
      .returning('attempts')
      .executeTakeFirst();
    return row?.attempts ?? 0;
  }

  async status(): Promise<SinkStatus> {
    const counts = await this.db.query
      .selectFrom('sinkEvents')
      .select([
        sql<number>`(count(*) filter (where status = 'pending'))::integer`.as('pending'),
        sql<number>`(count(*) filter (where status = 'failed'))::integer`.as('failed'),
        sql<Date | null>`min(occurred_at) filter (where status = 'pending')`.as('oldestPendingAt'),
      ])
      .where((eb) => eb.or([eb('status', '=', 'pending'), eb('status', '=', 'failed')]))
      .executeTakeFirstOrThrow();
    return counts;
  }

  async deleteFinishedBefore(cutoff: Date, limit: number): Promise<number> {
    const result = await this.db.query
      .deleteFrom('sinkEvents')
      .where('eventId', 'in', (eb) =>
        eb.selectFrom('sinkEvents').select('eventId').where('finishedAt', '<', cutoff).limit(limit),
      )
      .executeTakeFirst();
    return Number(result.numDeletedRows);
  }

  private async finish(
    eventId: string,
    change: { status: 'sent' | 'skipped' | 'failed'; skipReason?: SkipReason; lastError?: string },
  ): Promise<void> {
    await this.db.query
      .updateTable('sinkEvents')
      .set({ ...change, nextAttemptAt: null, finishedAt: sql<Date>`now()` })
      .where('eventId', '=', eventId)
      .where('status', '=', 'pending')
      .execute();
  }
}
