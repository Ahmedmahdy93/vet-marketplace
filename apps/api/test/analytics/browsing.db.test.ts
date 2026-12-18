import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { CONSENT_POLICY_VERSION, serializeFirstTouch } from '@vet/analytics-events';
import type { Job } from 'bullmq';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/create-app.js';
import { ArchiveRetention } from '../../src/modules/analytics/application/archive-retention.js';
import {
  ANALYTICS_SINK,
  type AnalyticsSink,
  BROWSING_REPOSITORY,
  type BrowsingRepository,
  REPORTS_REPOSITORY,
  type ReportsRepository,
  VIEW_COUNTER,
  type ViewCounter,
} from '../../src/modules/analytics/application/ports.js';
import { ViewFlush } from '../../src/modules/analytics/application/product-views.js';
import { Projector } from '../../src/modules/analytics/application/projector.js';
import { SinkRelay } from '../../src/modules/analytics/application/sink-relay.js';
import { viewCounterDays } from '../../src/modules/analytics/domain/browsing.js';
import { addDays, cairoDay } from '../../src/modules/analytics/domain/report-period.js';
import { type SinkDelivery, SinkRefusedError } from '../../src/modules/analytics/domain/sink.js';
import { UNIT_OF_WORK, type UnitOfWork } from '../../src/shared/database/unit-of-work.js';
import { deliveryJobId, type DomainEvent, EventConsumers } from '../../src/shared/events/index.js';
import { uuidv7 } from '../../src/shared/ids/uuidv7.js';
import {
  ERROR_REPORTER,
  type ErrorReportContext,
  type ErrorReporter,
} from '../../src/shared/sentry/error-reporter.js';
import { createTestDatabase, type TestDatabase } from '../database/support.js';

type App = Parameters<typeof request>[0];

interface SessionBody {
  accessToken: string;
  user: { id: string };
}

interface Versioned {
  id: string;
  version: number;
}

interface OutboxRow {
  id: string;
  event_type: string;
  schema_version: number;
  aggregate_type: string;
  aggregate_id: string;
  sequence_number: string;
  payload: Record<string, unknown>;
  actor: DomainEvent['actor'];
  request_context: DomainEvent['requestContext'];
  occurred_at: Date;
}

interface SinkRow {
  event_id: string;
  kind: string;
  posthog_event: string | null;
  distinct_id: string;
  status: string;
  skip_reason: string | null;
  attempts: number;
  last_error: string | null;
  waits: boolean;
}

interface StatusBody {
  serverEvents: {
    enabled: boolean;
    pending: number;
    failed: number;
    oldestPendingAt: string | null;
  };
}

const OUTBOX_COLUMNS =
  'id, event_type, schema_version, aggregate_type, aggregate_id, sequence_number, payload, actor, request_context, occurred_at';

const BROWSER =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const CRAWLER = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';

class RecordingReporter implements ErrorReporter {
  readonly reports: { error: unknown; context: ErrorReportContext }[] = [];

  report(error: unknown, context: ErrorReportContext = {}): void {
    this.reports.push({ error, context });
  }

  async close(): Promise<void> {
    await Promise.resolve();
  }
}

/** PostHog as the test sees it: what it was sent, or the failure it answers with. */
class RecordingSink implements AnalyticsSink {
  readonly enabled = true;
  readonly delivered: SinkDelivery[] = [];
  failure: (() => Error) | undefined;

  deliver(delivery: SinkDelivery): Promise<void> {
    if (this.failure !== undefined) return Promise.reject(this.failure());
    this.delivered.push(delivery);
    return Promise.resolve();
  }
}

describe('analytics: product views, search counts, first touch and PostHog server events', () => {
  const reporter = new RecordingReporter();
  const sink = new RecordingSink();
  let database: TestDatabase;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  const password = 'correct horse battery staple';
  let admin: SessionBody;
  let ops: SessionBody;
  let amoxi: Versioned;
  let vitamin: Versioned;
  const handed = new Set<string>();

  async function master<T extends pg.QueryResultRow>(
    text: string,
    values: unknown[] = [],
  ): Promise<T[]> {
    const client = new pg.Client({
      host: process.env.DB_HOST ?? 'localhost',
      port: Number.parseInt(process.env.DB_PORT ?? '5432', 10),
      user: process.env.DB_MASTER_USER ?? 'vet',
      password: process.env.DB_MASTER_PASSWORD ?? 'vet',
      database: database.name,
    });
    await client.connect();
    try {
      return (await client.query<T>(text, values)).rows;
    } finally {
      await client.end();
    }
  }

  const bearer = (session: SessionBody) => ({ Authorization: `Bearer ${session.accessToken}` });

  async function signIn(identifier: string): Promise<SessionBody> {
    const response = await request(server())
      .post('/v1/auth/sign-in')
      .send({ identifier, password });
    expect(response.status).toBe(200);
    return response.body as SessionBody;
  }

  async function signUp(
    identifier: string,
    options: { staffRole?: string; firstTouch?: string } = {},
  ): Promise<SessionBody> {
    const sent = request(server()).post('/v1/auth/sign-up');
    if (options.firstTouch !== undefined) void sent.set('X-First-Touch', options.firstTouch);
    expect((await sent.send({ identifier, password })).status).toBe(202);
    const session = await signIn(identifier);
    if (options.staffRole === undefined) return session;
    await master('insert into identity.staff_roles (user_id, role) values ($1, $2)', [
      session.user.id,
      options.staffRole,
    ]);
    return signIn(identifier);
  }

  const toEvent = (row: OutboxRow): DomainEvent => ({
    id: row.id,
    type: row.event_type,
    schemaVersion: row.schema_version,
    aggregateType: row.aggregate_type,
    aggregateId: row.aggregate_id,
    sequenceNumber: Number(row.sequence_number),
    payload: row.payload,
    actor: row.actor,
    requestContext: row.request_context,
    occurredAt: row.occurred_at.toISOString(),
  });

  async function outboxEvents(): Promise<DomainEvent[]> {
    const tables = await master<{ schema: string }>(
      "select table_schema as schema from information_schema.tables where table_name = 'outbox_events' order by 1",
    );
    const rows = await master<OutboxRow>(
      `${tables
        .map(({ schema }) => `select ${OUTBOX_COLUMNS} from ${schema}.outbox_events`)
        .join(' union all ')} order by occurred_at, sequence_number`,
    );
    return rows.map(toEvent);
  }

  const handToAnalytics = (event: DomainEvent) =>
    app.get(EventConsumers).process('analytics', {
      id: deliveryJobId(event.id, 'analytics'),
      data: event,
    } as unknown as Job);

  /** Hands Analytics every event it has not had yet, then projects them, as the worker would. */
  async function catchUp(): Promise<void> {
    for (const event of await outboxEvents()) {
      if (handed.has(event.id)) continue;
      await handToAnalytics(event);
      handed.add(event.id);
    }
    await app.get(Projector).runDue();
  }

  /** An event as another module would publish it, for flows this test does not walk through. */
  function event(
    type: string,
    payload: Record<string, unknown>,
    actorUserId: string | null,
  ): DomainEvent {
    return {
      id: uuidv7(),
      type,
      schemaVersion: 1,
      aggregateType: type.split('.')[1] ?? 'event',
      aggregateId: uuidv7(),
      sequenceNumber: type === 'search.SearchPerformed' ? 0 : 1,
      payload,
      actor: actorUserId === null ? null : { userId: actorUserId },
      requestContext: null,
      occurredAt: new Date().toISOString(),
    };
  }

  async function publishedProduct(categoryId: string, name: string): Promise<Versioned> {
    const created = await request(server())
      .post('/v1/admin/catalog/products')
      .set(bearer(admin))
      .send({
        categoryId,
        packQuantity: 100,
        packUnitCode: 'ml',
        translations: {
          ar: { name: `${name} بالعربية`, description: 'وصف المنتج.' },
          en: { name, description: `${name}, described.` },
        },
      });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const product = created.body as Versioned;
    const live = await request(server())
      .post(`/v1/admin/catalog/products/${product.id}/publish`)
      .set(bearer(admin))
      .send({ version: product.version });
    expect(live.status, JSON.stringify(live.body)).toBe(200);
    return live.body as Versioned;
  }

  const view = (productId: string, userAgent = BROWSER) =>
    request(server()).post('/v1/product-views').set('User-Agent', userAgent).send({ productId });

  /** Sends `times` views of the page from one browser and answers each status. */
  async function viewTimes(productId: string, times: number): Promise<number[]> {
    const statuses: number[] = [];
    for (let sent = 0; sent < times; sent += 1) statuses.push((await view(productId)).status);
    return statuses;
  }

  async function viewCounts(): Promise<{ product_id: string; views: string }[]> {
    return master(
      'select product_id, views::text from analytics.product_view_counts order by product_id',
    );
  }

  async function sinkRows(): Promise<SinkRow[]> {
    return master<SinkRow>(
      `select event_id, kind, posthog_event, distinct_id, status, skip_reason, attempts, last_error,
              coalesce(next_attempt_at > now(), false) as waits
         from analytics.sink_events order by occurred_at, event_id`,
    );
  }

  beforeAll(async () => {
    database = await createTestDatabase();
    process.env.AUTH_TOKEN_SECRET = 'a-test-secret-that-is-long-enough-for-hs256';
    // Queues and view counters of this run only, whatever an earlier run left in Redis.
    process.env.JOBS_PREFIX = `test-${randomUUID().slice(0, 8)}`;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ERROR_REPORTER)
      .useValue(reporter)
      .overrideProvider(ANALYTICS_SINK)
      .useValue(sink)
      .compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
    admin = await signUp('admin@browsing-test.eg', { staffRole: 'admin' });
    ops = await signUp('ops@browsing-test.eg', { staffRole: 'ops' });

    expect(
      (await request(server()).post('/v1/admin/catalog/launch-terms').set(bearer(admin))).status,
    ).toBe(200);
    const category = await request(server())
      .post('/v1/admin/catalog/terms/categories')
      .set(bearer(admin))
      .send({ translations: { ar: { name: 'أدوية' }, en: { name: 'Medicines' } } });
    expect(category.status, JSON.stringify(category.body)).toBe(201);
    const medicines = category.body as Versioned;
    amoxi = await publishedProduct(medicines.id, 'Amoxicillin');
    vitamin = await publishedProduct(medicines.id, 'Vitamin E');
    // Analytics learns the products from Catalog's events.
    await catchUp();
  });

  afterAll(async () => {
    await app.close();
    await database.drop();
    delete process.env.JOBS_PREFIX;
  });

  it('counts views from browsers once per flush, drops bots and unknown products, and limits each address', async () => {
    const today = cairoDay(new Date());
    expect(await viewTimes(amoxi.id, 3)).toEqual([204, 204, 204]);
    expect((await view(vitamin.id)).status).toBe(204);
    // Bots and requests that name no browser get the same answer and count nothing.
    expect((await view(amoxi.id, CRAWLER)).status).toBe(204);
    expect((await view(amoxi.id, '')).status).toBe(204);
    // An id Analytics does not know is dropped at the flush.
    expect([(await view(randomUUID())).status, (await view(randomUUID())).status]).toEqual([
      204, 204,
    ]);
    expect((await view('not-a-uuid')).status).toBe(422);
    expect(
      (
        await request(server())
          .post('/v1/product-views')
          .set('User-Agent', BROWSER)
          .send({ productId: amoxi.id, userId: randomUUID() })
      ).status,
    ).toBe(422);
    expect(await viewCounts()).toEqual([]);

    expect(await app.get(ViewFlush).run()).toEqual({
      flushes: 1,
      products: 2,
      views: 4,
      droppedViews: 2,
    });
    const expected = [
      { product_id: amoxi.id, views: '3' },
      { product_id: vitamin.id, views: '1' },
    ].sort((a, b) => (a.product_id < b.product_id ? -1 : 1));
    expect(await viewCounts()).toEqual(expected);
    const [flush] = await master<{
      day: string;
      products: number;
      views: string;
      dropped_views: string;
    }>('select day::text, products, views::text, dropped_views::text from analytics.view_flushes');
    expect(flush).toEqual({ day: today, products: 2, views: '4', dropped_views: '2' });
    expect(await app.get(ViewFlush).run()).toEqual({
      flushes: 0,
      products: 0,
      views: 0,
      droppedViews: 0,
    });

    // A run that stops after its transaction committed, before Redis forgot the counter: the next
    // run finds the sealed counter, sees its flush recorded and only forgets it.
    expect((await view(amoxi.id)).status).toBe(204);
    const counter = app.get<ViewCounter>(VIEW_COUNTER);
    await counter.seal(viewCounterDays(new Date()));
    const [sealed] = await counter.sealed();
    if (sealed === undefined) throw new Error('nothing sealed');
    const uow = app.get<UnitOfWork>(UNIT_OF_WORK);
    await uow.run(() => app.get<BrowsingRepository>(BROWSING_REPOSITORY).applyViewFlush(sealed));
    expect(await app.get(ViewFlush).run()).toMatchObject({ flushes: 0 });
    expect(await counter.sealed()).toEqual([]);
    expect((await viewCounts()).find((row) => row.product_id === amoxi.id)?.views).toBe('4');

    // Store reports count a merged duplicate's views under the product it went into.
    await master('update analytics.products set merged_into_id = $1 where product_id = $2', [
      amoxi.id,
      vitamin.id,
    ]);
    const views = await app
      .get<ReportsRepository>(REPORTS_REPOSITORY)
      .productViews([amoxi.id], { from: addDays(today, -1), to: today });
    expect(views.get(amoxi.id)).toBe(5);
    await master('update analytics.products set merged_into_id = null where product_id = $1', [
      vitamin.id,
    ]);

    // Sixty views a minute from one address, then 429.
    const answers = await viewTimes(amoxi.id, 60);
    expect(answers).toContain(429);
    expect(answers.filter((status) => status === 204).length).toBeLessThan(60);
  });

  it('counts the first page of each search once, by day, language and scrubbed term', async () => {
    const search = (term: string | null, resultCount: number, page = 1, language = 'ar') =>
      event(
        'search.SearchPerformed',
        { term, script: 'arabic', language, regionCode: 'EG-C', resultCount, page, filters: {} },
        null,
      );
    const first = search('فيتامين', 3);
    await handToAnalytics(first);
    // The same delivery again (a retried job) counts nothing more.
    await handToAnalytics(first);
    await handToAnalytics(search('فيتامين', 0));
    await handToAnalytics(search('فيتامين', 3, 2));
    await handToAnalytics(search('call 0100 123 4567', 0));
    await handToAnalytics(search('Drontal', 5, 1, 'en'));
    const today = cairoDay(new Date());
    expect(
      await master(
        'select day::text, language_code, term, searches, zero_result_searches from analytics.search_terms_daily order by language_code',
      ),
    ).toEqual([
      { day: today, language_code: 'ar', term: 'فيتامين', searches: 2, zero_result_searches: 1 },
      { day: today, language_code: 'en', term: 'drontal', searches: 1, zero_result_searches: 0 },
    ]);
    // Searches are counted, never archived.
    expect(
      await master(
        "select count(*)::integer as count from analytics.domain_events where event_type = 'search.SearchPerformed'",
      ),
    ).toEqual([{ count: 0 }]);
  });

  it('keeps where a person first came from, gives it to their organization and sums revenue by channel', async () => {
    const mona = await signUp('mona@browsing-test.eg', {
      firstTouch: serializeFirstTouch({
        source: 'Facebook',
        medium: 'cpc',
        campaign: 'launch',
        referrerDomain: 'l.facebook.com',
      }),
    });
    const omar = await signUp('omar@browsing-test.eg');
    const sara = await signUp('sara@browsing-test.eg', { firstTouch: 'v=2&s=google' });
    const registered = (await outboxEvents()).filter(
      (candidate) => candidate.type === 'identity.UserRegistered',
    );
    const touchOf = (userId: string) =>
      registered.find((candidate) => candidate.aggregateId === userId)?.payload.firstTouch;
    expect(touchOf(mona.user.id)).toEqual({
      source: 'facebook',
      medium: 'cpc',
      campaign: 'launch',
      referrerDomain: 'l.facebook.com',
    });
    expect(touchOf(omar.user.id)).toBeNull();
    expect(touchOf(sara.user.id)).toBeNull();

    const organization = async (owner: SessionBody, name: string) => {
      const created = await request(server())
        .post('/v1/organizations')
        .set(bearer(owner))
        .send({ name, buyerType: 'clinic' });
      expect(created.status, JSON.stringify(created.body)).toBe(201);
      return (created.body as { id: string }).id;
    };
    const monaClinic = await organization(mona, 'عيادة منى');
    const omarClinic = await organization(omar, 'عيادة عمر');
    await catchUp();
    expect(
      await master(
        'select user_id, source, medium, campaign, referrer_domain from analytics.user_first_touch',
      ),
    ).toEqual([
      {
        user_id: mona.user.id,
        source: 'facebook',
        medium: 'cpc',
        campaign: 'launch',
        referrer_domain: 'l.facebook.com',
      },
    ]);
    expect(
      await master(
        'select organization_id, source, campaign from analytics.organization_first_touch',
      ),
    ).toEqual([{ organization_id: monaClinic, source: 'facebook', campaign: 'launch' }]);

    // Two orders: one from the campaign's clinic, one from a clinic nobody knows the source of.
    const placedAt = new Date().toISOString();
    for (const [organizationId, number, total] of [
      [monaClinic, '2001-1', '300.00'],
      [omarClinic, '2002-1', '120.00'],
    ] as const) {
      await master(
        `insert into analytics.order_facts (order_id, number, checkout_id, organization_id, seller_id,
           seller_is_platform, payment_method, region_code, placed_at, lines_total, delivery_fee,
           rounding_amount, total_due, commission_total, line_count, status, status_sequence)
         values ($1, $2, $3, $4, $5, false, 'cod', 'EG-C', $6, $7, 0, 0, $7, 0, 1, 'placed', 1)`,
        [uuidv7(), number, uuidv7(), organizationId, uuidv7(), placedAt, total],
      );
    }
    expect(
      await master(
        'select source, medium, campaign, orders, buyers, gmv::text from analytics.revenue_by_channel_monthly order by gmv',
      ),
    ).toEqual([
      {
        source: '(unknown)',
        medium: '(unknown)',
        campaign: '(none)',
        orders: 1,
        buyers: 1,
        gmv: '120.00000',
      },
      {
        source: 'facebook',
        medium: 'cpc',
        campaign: 'launch',
        orders: 1,
        buyers: 1,
        gmv: '300.00000',
      },
    ]);
  });

  it('sends server events for people who accepted analytics, and deletes a person after erasure', async () => {
    const lina = await signUp('lina@browsing-test.eg');
    const karim = await signUp('karim@browsing-test.eg');
    const granted = await request(server())
      .post('/v1/me/consents')
      .set(bearer(lina))
      .send({ purpose: 'analytics', granted: true, policyVersion: CONSENT_POLICY_VERSION });
    expect(granted.status, JSON.stringify(granted.body)).toBeLessThan(300);
    const checkout = event(
      'checkout.CheckoutCompleted',
      {
        checkoutId: uuidv7(),
        number: '1042',
        cartId: uuidv7(),
        organizationId: uuidv7(),
        lineCount: 2,
        totalDue: '480.00',
        orders: [
          {
            orderId: uuidv7(),
            number: '1042-1',
            sellerId: uuidv7(),
            paymentMethod: 'cod',
            paymentId: uuidv7(),
            totalDue: '480.00',
          },
        ],
      },
      lina.user.id,
    );
    await handToAnalytics(checkout);
    await catchUp();

    sink.delivered.length = 0;
    const run = await app.get(SinkRelay).runDue();
    expect(run.interrupted).toBe(false);
    const sent = sink.delivered.map((delivery) => [
      delivery.kind === 'capture' ? delivery.event : delivery.kind,
      delivery.distinctId,
    ]);
    expect(sent).toContainEqual(['user_registered', lina.user.id]);
    expect(sent).toContainEqual(['checkout_completed', lina.user.id]);
    expect(sent).not.toContainEqual(['user_registered', karim.user.id]);
    const checkoutSent = sink.delivered.find((delivery) => delivery.eventId === checkout.id);
    expect(checkoutSent).toMatchObject({
      kind: 'capture',
      event: 'checkout_completed',
      properties: { order_count: 1, line_count: 2, payment_methods: ['cod'] },
    });
    expect(JSON.stringify(sink.delivered)).not.toContain('480.00');
    const rows = await sinkRows();
    expect(rows.find((row) => row.distinct_id === karim.user.id)).toMatchObject({
      status: 'skipped',
      skip_reason: 'no_consent',
    });
    expect(rows.filter((row) => row.status === 'pending')).toEqual([]);

    // An outage: the row counts a try, waits, and the run ends; the status page shows it.
    const second = event(
      'quotes.QuoteAccepted',
      {
        quoteId: uuidv7(),
        requestId: uuidv7(),
        organizationId: uuidv7(),
        sellerId: uuidv7(),
        orderId: uuidv7(),
        paymentMethod: 'instapay',
        lineCount: 1,
        totalDue: '99.00',
      },
      lina.user.id,
    );
    await handToAnalytics(second);
    await catchUp();
    sink.failure = () => new Error('PostHog answered 503');
    expect(await app.get(SinkRelay).runDue()).toMatchObject({ interrupted: true, sent: 0 });
    expect((await sinkRows()).find((row) => row.event_id === second.id)).toMatchObject({
      status: 'pending',
      attempts: 1,
      last_error: 'Error: PostHog answered 503',
      waits: true,
    });
    const status = await request(server()).get('/v1/admin/analytics/status').set(bearer(ops));
    expect(status.status).toBe(200);
    expect((status.body as StatusBody).serverEvents).toMatchObject({
      enabled: true,
      pending: 1,
      failed: 0,
    });

    // Erasure: the waiting event is skipped, the first touch goes and PostHog deletes the person.
    sink.failure = undefined;
    const erased = await request(server())
      .post('/v1/me/erasure')
      .set(bearer(lina))
      .send({ password });
    expect(erased.status).toBe(204);
    await catchUp();
    expect((await sinkRows()).find((row) => row.event_id === second.id)).toMatchObject({
      status: 'skipped',
      skip_reason: 'erased',
    });
    sink.delivered.length = 0;
    await app.get(SinkRelay).runDue();
    expect(sink.delivered).toEqual([
      expect.objectContaining({ kind: 'delete_person', distinctId: lina.user.id }),
    ]);

    // A request PostHog refuses fails for good, and Sentry hears of it.
    const consent = await request(server())
      .post('/v1/me/consents')
      .set(bearer(karim))
      .send({ purpose: 'analytics', granted: true, policyVersion: CONSENT_POLICY_VERSION });
    expect(consent.status).toBeLessThan(300);
    await handToAnalytics(
      event('quotes.QuoteAccepted', { ...second.payload, quoteId: uuidv7() }, karim.user.id),
    );
    await catchUp();
    sink.failure = () => new SinkRefusedError('PostHog answered 400');
    const reportsBefore = reporter.reports.length;
    expect(await app.get(SinkRelay).runDue()).toMatchObject({ failed: 1, interrupted: false });
    expect(reporter.reports.slice(reportsBefore)).toEqual([
      expect.objectContaining({ context: { kind: 'analytics.sink' } }),
    ]);
    sink.failure = undefined;
    const after = await request(server()).get('/v1/admin/analytics/status').set(bearer(ops));
    expect((after.body as StatusBody).serverEvents).toMatchObject({ pending: 0, failed: 1 });
  });

  it('gives an organization its owner’s first touch whichever comes first, and keeps nothing of an erased person', async () => {
    const userEvent = (type: string, userId: string, payload: Record<string, unknown>) => ({
      ...event(type, payload, null),
      aggregateType: 'user',
      aggregateId: userId,
    });
    const registration = (userId: string, source: string) =>
      userEvent('identity.UserRegistered', userId, {
        userId,
        method: 'password',
        platform: 'web',
        preferredLanguage: 'ar',
        firstTouch: { source, medium: 'social', campaign: null, referrerDomain: null },
      });
    const archivedTouch = async (userId: string) => {
      const [row] = await master<{ has: boolean }>(
        "select payload ? 'firstTouch' as has from analytics.domain_events where event_type = 'identity.UserRegistered' and aggregate_id = $1",
        [userId],
      );
      return row?.has;
    };

    // The organization reaches Analytics before its owner's registration: it waits for it.
    const owner = uuidv7();
    const organizationId = uuidv7();
    await handToAnalytics({
      ...event('organizations.OrganizationCreated', { organizationId, ownerUserId: owner }, owner),
      aggregateId: organizationId,
    });
    await app.get(Projector).runDue();
    expect(
      await master('select owner_user_id from analytics.organization_first_touch_waits'),
    ).toEqual([{ owner_user_id: owner }]);
    await handToAnalytics(registration(owner, 'instagram'));
    await app.get(Projector).runDue();
    expect(
      await master(
        'select source, medium from analytics.organization_first_touch where organization_id = $1',
        [organizationId],
      ),
    ).toEqual([{ source: 'instagram', medium: 'social' }]);
    expect(await master('select 1 from analytics.organization_first_touch_waits')).toEqual([]);

    // Erased before the registration is projected: no first touch is kept, nothing is sent.
    const gone = uuidv7();
    await handToAnalytics(userEvent('identity.UserErased', gone, { userId: gone }));
    await app.get(Projector).runDue();
    const late = registration(gone, 'tiktok');
    await handToAnalytics(late);
    await app.get(Projector).runDue();
    expect(
      await master('select 1 from analytics.user_first_touch where user_id = $1', [gone]),
    ).toEqual([]);
    expect(await archivedTouch(gone)).toBe(false);
    expect((await sinkRows()).find((row) => row.event_id === late.id)).toMatchObject({
      kind: 'capture',
      status: 'skipped',
      skip_reason: 'erased',
    });

    // Erased after: the archived registration loses its first touch too, so a replay cannot
    // bring it back.
    const nadia = await signUp('nadia@browsing-test.eg', {
      firstTouch: serializeFirstTouch({
        source: 'Google',
        medium: 'cpc',
        campaign: 'winter',
        referrerDomain: null,
      }),
    });
    await catchUp();
    expect(await archivedTouch(nadia.user.id)).toBe(true);
    const erased = await request(server())
      .post('/v1/me/erasure')
      .set(bearer(nadia))
      .send({ password });
    expect(erased.status).toBe(204);
    await catchUp();
    expect(await archivedTouch(nadia.user.id)).toBe(false);
    expect(
      await master('select 1 from analytics.user_first_touch where user_id = $1', [nadia.user.id]),
    ).toEqual([]);
  });

  it('deletes old processed events, flush records and finished server events', async () => {
    await master(
      "update analytics.processed_events set processed_at = now() - interval '36 days' where event_id in (select event_id from analytics.processed_events limit 3)",
    );
    await master("update analytics.view_flushes set flushed_at = now() - interval '8 days'");
    await master(
      "update analytics.sink_events set finished_at = now() - interval '31 days' where status <> 'pending'",
    );
    const [finished] = await master<{ count: number }>(
      "select count(*)::integer as count from analytics.sink_events where status <> 'pending'",
    );
    const [flushes] = await master<{ count: number }>(
      'select count(*)::integer as count from analytics.view_flushes',
    );
    expect(await app.get(ArchiveRetention).run()).toEqual({
      archived: 0,
      processed: 3,
      flushes: flushes?.count,
      sinkEvents: finished?.count,
    });
    expect(
      await master(
        "select count(*)::integer as count from analytics.sink_events where status <> 'pending'",
      ),
    ).toEqual([{ count: 0 }]);
  });
});
