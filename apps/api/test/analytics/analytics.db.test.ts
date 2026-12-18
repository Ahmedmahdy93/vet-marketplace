import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Job } from 'bullmq';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/create-app.js';
import { ArchiveRetention } from '../../src/modules/analytics/application/archive-retention.js';
import { EventInbox } from '../../src/modules/analytics/application/event-inbox.js';
import { NightlyCheck } from '../../src/modules/analytics/application/nightly-check.js';
import { ViewFlush } from '../../src/modules/analytics/application/product-views.js';
import { Projector } from '../../src/modules/analytics/application/projector.js';
import { addDays, cairoDay } from '../../src/modules/analytics/domain/report-period.js';
import { AnalyticsJobs } from '../../src/modules/analytics/infrastructure/analytics-jobs.js';
import { StatementRun } from '../../src/modules/commission/application/statement-run.js';
import { cairoMonth, nextMonth } from '../../src/modules/commission/domain/statement.js';
import { OnSellerApproved } from '../../src/modules/commission/infrastructure/on-seller-approved.js';
import { OnSellerChanged } from '../../src/modules/offers/infrastructure/on-seller-changed.js';
import { OrderDeadlines } from '../../src/modules/orders/application/order-deadlines.js';
import { UNIT_OF_WORK, type UnitOfWork } from '../../src/shared/database/unit-of-work.js';
import { deliveryJobId, type DomainEvent, EventConsumers } from '../../src/shared/events/index.js';
import { Queues } from '../../src/shared/jobs/index.js';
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

interface ProblemBody {
  code: string;
  params?: Record<string, unknown>;
}

interface CheckoutBody {
  orders: { id: string; number: string; sellerId: string }[];
}

interface SalesBody {
  period: { from: string; to: string };
  totals: {
    orders: number;
    gmv: string;
    averageOrderValue: string | null;
    closedOrders: number;
    netSales: string;
    commission: string;
  };
  days: {
    day: string;
    orders: number;
    gmv: string;
    closedOrders: number;
    netSales: string;
    commission: string;
  }[];
}

interface TopProductsBody {
  period: { from: string; to: string };
  products: {
    productId: string;
    name: string | null;
    language: string | null;
    orders: number;
    quantity: number;
    gmv: string;
    views: number;
  }[];
}

interface StatusBody {
  waiting: number;
  failed: number;
  oldestWaitingAt: string | null;
  failures: {
    eventId: string;
    eventType: string;
    occurredAt: string;
    attempts: number;
    lastError: string | null;
  }[];
  checks: {
    checkKind: string;
    period: string;
    checked: number;
    gaps: Record<string, string>[];
    ranAt: string;
  }[];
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

interface ArchiveRow {
  event_id: string;
  attempts: number;
  last_error: string | null;
  projected_at: Date | null;
  wait_seconds: number | null;
}

interface OrderFactRow {
  number: string;
  status: string;
  status_sequence: string;
  line_count: number;
  lines_total: string;
  delivery_fee: string;
  total_due: string;
  commission_total: string;
  placed_at: Date;
  accepted_at: Date | null;
  shipped_at: Date | null;
  delivered_at: Date | null;
  cancelled_at: Date | null;
  cancelled_by: string | null;
  closed_at: Date | null;
}

const OUTBOX_COLUMNS =
  'id, event_type, schema_version, aggregate_type, aggregate_id, sequence_number, payload, actor, request_context, occurred_at';

const BROWSER =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** Tells the test what Sentry would have heard. */
class RecordingReporter implements ErrorReporter {
  readonly reports: { error: unknown; context: ErrorReportContext }[] = [];

  report(error: unknown, context: ErrorReportContext = {}): void {
    this.reports.push({ error, context });
  }

  async close(): Promise<void> {
    await Promise.resolve();
  }
}

const nileApplication = {
  name: 'Nile Vet Supplies',
  legalName: 'Nile Veterinary Supplies LLC',
  commercialRegisterNumber: '123456',
  taxNumber: '123456789',
  regionCode: 'EG-C',
  city: 'Cairo',
  addressLine: '12 Nile Street, Maadi',
};

const deltaApplication = {
  name: 'Delta Pharma Vet',
  legalName: 'Delta Pharma LLC',
  commercialRegisterNumber: '654321',
  taxNumber: '987123456',
  regionCode: 'EG-C',
  city: 'Cairo',
  addressLine: '3 Delta Road, Nasr City',
};

describe('analytics: the event archive, the facts, the store reports and the nightly check', () => {
  const reporter = new RecordingReporter();
  let database: TestDatabase;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  const password = 'correct horse battery staple';
  let admin: SessionBody;
  let ops: SessionBody;
  let clinicOwner: SessionBody;
  let nileOwner: SessionBody;
  let deltaOwner: SessionBody;
  let stranger: SessionBody;
  let nile: Versioned;
  let delta: Versioned;
  let amoxi: Versioned;
  let vitamin: Versioned;
  let nileAmoxi: Versioned;
  let nileVitamin: Versioned;
  let deltaAmoxi: Versioned;
  let clinic: { id: string };
  let cairo: { id: string };
  let projector: Projector;
  /** The first checkout's orders: Nile's is delivered and closed, Delta's cancelled by the buyer. */
  let nileOrder: { id: string; number: string };
  let deltaOrder: { id: string; number: string };
  /** Events handed to Analytics, as the worker hands each once. */
  const archived = new Set<string>();
  const committed = new Set<string>();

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

  async function signUp(identifier: string, staffRole?: string): Promise<SessionBody> {
    expect(
      (await request(server()).post('/v1/auth/sign-up').send({ identifier, password })).status,
    ).toBe(202);
    const session = await signIn(identifier);
    if (staffRole === undefined) return session;
    await master('insert into identity.staff_roles (user_id, role) values ($1, $2)', [
      session.user.id,
      staffRole,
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

  /** Every module's outbox, oldest event first. */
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

  const handTo = (consumer: string, event: DomainEvent) =>
    app.get(EventConsumers).process(consumer, {
      id: deliveryJobId(event.id, consumer),
      data: event,
    } as unknown as Job);

  /** Hands Analytics the events it has not had yet (those `only` picks), as the worker would. */
  async function archive(only: (event: DomainEvent) => boolean = () => true): Promise<number> {
    let handed = 0;
    for (const event of await outboxEvents()) {
      if (archived.has(event.id) || !only(event)) continue;
      await handTo('analytics', event);
      archived.add(event.id);
      handed += 1;
    }
    return handed;
  }

  /** Hands Commission the order closings it has not had yet. */
  async function deliverClosings(): Promise<void> {
    for (const event of await outboxEvents()) {
      if (event.type !== 'orders.OrderClosed' || committed.has(event.id)) continue;
      await handTo('commission', event);
      committed.add(event.id);
    }
  }

  async function deliverSellerEvents(sellerId: string): Promise<void> {
    const rows = await master<OutboxRow>(
      `select ${OUTBOX_COLUMNS} from sellers.outbox_events where aggregate_id = $1 and event_type like 'sellers.Seller%' order by sequence_number`,
      [sellerId],
    );
    for (const row of rows) {
      await app.get(OnSellerChanged).handle(toEvent(row));
      if (row.event_type === 'sellers.SellerApproved') {
        await app.get(OnSellerApproved).handle(toEvent(row));
      }
    }
  }

  async function adminSeller(id: string): Promise<Versioned> {
    const current = await request(server()).get(`/v1/admin/sellers/${id}`).set(bearer(admin));
    expect(current.status).toBe(200);
    return current.body as Versioned;
  }

  async function openSeller(owner: SessionBody, application: object): Promise<Versioned> {
    const applied = await request(server())
      .post('/v1/sellers')
      .set(bearer(owner))
      .send(application);
    expect(applied.status, JSON.stringify(applied.body)).toBe(201);
    const { id } = applied.body as Versioned;
    const zoned = await request(server())
      .put(`/v1/admin/sellers/${id}/delivery-zones`)
      .set(bearer(admin))
      .send({
        zones: [{ regionCode: 'EG-C', mode: 'self', fee: '15' }],
        version: (await adminSeller(id)).version,
      });
    expect(zoned.status, JSON.stringify(zoned.body)).toBe(200);
    const approved = await request(server())
      .post(`/v1/admin/sellers/${id}/approve`)
      .set(bearer(admin))
      .send({ version: (await adminSeller(id)).version });
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    await deliverSellerEvents(id);
    return approved.body as Versioned;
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

  async function offer(sellerId: string, who: SessionBody, body: object): Promise<Versioned> {
    const response = await request(server())
      .post(`/v1/sellers/${sellerId}/offers`)
      .set(bearer(who))
      .send(body);
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return response.body as Versioned;
  }

  /** Fills the clinic's cart and checks it out, cash on delivery; answers each store's order. */
  async function placeOrders(
    lines: { offerId: string; quantity: number }[],
    sellerIds: string[],
  ): Promise<Map<string, { id: string; number: string }>> {
    for (const line of lines) {
      const added = await request(server())
        .post(`/v1/organizations/${clinic.id}/cart/items`)
        .set(bearer(clinicOwner))
        .send(line);
      expect(added.status, JSON.stringify(added.body)).toBe(200);
    }
    const response = await request(server())
      .post(`/v1/organizations/${clinic.id}/checkout`)
      .set(bearer(clinicOwner))
      .set('Idempotency-Key', randomUUID())
      .send({
        addressId: cairo.id,
        payments: sellerIds.map((sellerId) => ({ sellerId, method: 'cod' })),
      });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return new Map((response.body as CheckoutBody).orders.map((order) => [order.sellerId, order]));
  }

  function orderOf(
    orders: Map<string, { id: string; number: string }>,
    sellerId: string,
  ): { id: string; number: string } {
    const order = orders.get(sellerId);
    if (order === undefined) throw new Error(`no order for ${sellerId}`);
    return order;
  }

  async function step(sellerId: string, orderId: string, action: string, version: number) {
    const response = await request(server())
      .post(`/v1/sellers/${sellerId}/orders/${orderId}/${action}`)
      .set(bearer(nileOwner))
      .send({ version });
    expect(response.status, `${action}: ${JSON.stringify(response.body)}`).toBe(200);
  }

  async function orderFact(orderId: string): Promise<OrderFactRow | undefined> {
    const [row] = await master<OrderFactRow>(
      `select number, status, status_sequence, line_count, lines_total::text, delivery_fee::text,
              total_due::text, commission_total::text, placed_at, accepted_at, shipped_at,
              delivered_at, cancelled_at, cancelled_by, closed_at
         from analytics.order_facts where order_id = $1`,
      [orderId],
    );
    return row;
  }

  /** When the order moved to `status`, as Orders recorded it. */
  async function changedAt(orderId: string, status: string): Promise<Date | undefined> {
    const [row] = await master<{ created_at: Date }>(
      'select created_at from orders.status_changes where order_id = $1 and to_status = $2',
      [orderId, status],
    );
    return row?.created_at;
  }

  const report = (path: string, who: SessionBody, query = '') =>
    request(server()).get(`${path}${query}`).set(bearer(who));
  const replay = (who: SessionBody) =>
    request(server()).post('/v1/admin/analytics/replays').set(bearer(who));
  const analyticsStatus = (who: SessionBody) =>
    request(server()).get('/v1/admin/analytics/status').set(bearer(who));

  beforeAll(async () => {
    database = await createTestDatabase();
    process.env.AUTH_TOKEN_SECRET = 'a-test-secret-that-is-long-enough-for-hs256';
    // Queues and view counters of this run only, whatever an earlier run left in Redis.
    process.env.JOBS_PREFIX = `test-${randomUUID().slice(0, 8)}`;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .overrideProvider(ERROR_REPORTER)
      .useValue(reporter)
      .compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
    projector = app.get(Projector);
    admin = await signUp('admin@analytics-test.eg', 'admin');
    ops = await signUp('ops@analytics-test.eg', 'ops');
    clinicOwner = await signUp('clinic@analytics-test.eg');
    nileOwner = await signUp('nile@analytics-test.eg');
    deltaOwner = await signUp('delta@analytics-test.eg');
    stranger = await signUp('stranger@analytics-test.eg');

    // No launch promotion: approval opens the default 5% for every category at once.
    const settings = await request(server()).get('/v1/admin/settings').set(bearer(admin));
    expect(settings.status).toBe(200);
    expect(
      (
        await request(server())
          .put('/v1/admin/settings')
          .set(bearer(admin))
          .send({ version: (settings.body as { version: number }).version, promoMonths: 0 })
      ).status,
    ).toBe(200);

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

    nile = await openSeller(nileOwner, nileApplication);
    delta = await openSeller(deltaOwner, deltaApplication);
    nileAmoxi = await offer(nile.id, nileOwner, {
      productId: amoxi.id,
      unitPrice: '100',
      onHand: 100,
    });
    nileVitamin = await offer(nile.id, nileOwner, {
      productId: vitamin.id,
      unitPrice: '37.45',
      onHand: 100,
    });
    deltaAmoxi = await offer(delta.id, deltaOwner, {
      productId: amoxi.id,
      unitPrice: '120',
      onHand: 100,
    });

    const createdClinic = await request(server())
      .post('/v1/organizations')
      .set(bearer(clinicOwner))
      .send({ name: 'عيادة الأمل', buyerType: 'clinic', taxNumber: '987654321' });
    expect(createdClinic.status, JSON.stringify(createdClinic.body)).toBe(201);
    clinic = createdClinic.body as { id: string };
    const address = await request(server())
      .post(`/v1/organizations/${clinic.id}/addresses`)
      .set(bearer(clinicOwner))
      .send({
        regionCode: 'EG-C',
        city: 'القاهرة',
        addressLine: '5 شارع فؤاد',
        contactName: 'د. منى',
        phone: '01012345678',
      });
    expect(address.status, JSON.stringify(address.body)).toBe(201);
    cairo = address.body as { id: string };
  });

  afterAll(async () => {
    await app.close();
    await database.drop();
    delete process.env.JOBS_PREFIX;
  });

  it('archives every event once and projects each order with its money as the order froze it', async () => {
    const orders = await placeOrders(
      [
        { offerId: nileAmoxi.id, quantity: 3 },
        { offerId: nileVitamin.id, quantity: 2 },
        { offerId: deltaAmoxi.id, quantity: 1 },
      ],
      [nile.id, delta.id],
    );
    nileOrder = orderOf(orders, nile.id);
    deltaOrder = orderOf(orders, delta.id);

    // Every event of every module is kept, by its id.
    const handed = await archive();
    expect(handed).toBeGreaterThan(10);
    const [stored] = await master<{ count: number }>(
      'select count(*)::integer as count from analytics.domain_events where projected_at is null',
    );
    expect(stored?.count).toBe(handed);
    const [placedEvent] = (await outboxEvents()).filter(
      (event) => event.type === 'orders.OrderPlaced' && event.aggregateId === nileOrder.id,
    );
    if (placedEvent === undefined) throw new Error('no OrderPlaced for the Nile order');
    // The same event again is kept once; a search is counted elsewhere, never archived.
    const uow = app.get<UnitOfWork>(UNIT_OF_WORK);
    const inbox = app.get(EventInbox);
    expect(await uow.run(() => inbox.receive(placedEvent))).toBe('duplicate');
    expect(
      await uow.run(() =>
        inbox.receive({ ...placedEvent, id: randomUUID(), type: 'search.SearchPerformed' }),
      ),
    ).toBe('not_archived');

    expect(await projector.runDue()).toEqual({ projected: handed, failed: 0, skipped: 0 });
    expect(await projector.runDue()).toEqual({ projected: 0, failed: 0, skipped: 0 });

    // The order's facts are the order's own numbers: 300.00 + 74.90 of lines, 5% of each.
    const truth = await master<{
      lines_total: string;
      delivery_fee: string;
      total_due: string;
      commission_total: string;
    }>(
      'select lines_total::text, delivery_fee::text, total_due::text, commission_total::text from orders.order_totals where order_id = $1',
      [nileOrder.id],
    );
    const fact = await orderFact(nileOrder.id);
    expect(fact).toMatchObject({
      number: nileOrder.number,
      status: 'placed',
      line_count: 2,
      lines_total: '374.90000',
      commission_total: '18.75000',
      accepted_at: null,
      closed_at: null,
    });
    expect({
      lines_total: fact?.lines_total,
      delivery_fee: fact?.delivery_fee,
      total_due: fact?.total_due,
      commission_total: fact?.commission_total,
    }).toEqual(truth[0]);
    expect(
      await master(
        `select product_id, quantity, unit_price::text, line_total::text, commission_percent::text, commission_amount::text, statement_id
           from analytics.order_line_facts where order_id = $1 order by quantity`,
        [nileOrder.id],
      ),
    ).toEqual([
      {
        product_id: vitamin.id,
        quantity: 2,
        unit_price: '37.45000',
        line_total: '74.90000',
        commission_percent: '5.00',
        commission_amount: '3.75000',
        statement_id: null,
      },
      {
        product_id: amoxi.id,
        quantity: 3,
        unit_price: '100.00000',
        line_total: '300.00000',
        commission_percent: '5.00',
        commission_amount: '15.00000',
        statement_id: null,
      },
    ]);

    // Names come from the stores' and the catalog's own events.
    expect(
      await master(
        'select store_name, status, is_platform from analytics.sellers where seller_id = $1',
        [nile.id],
      ),
    ).toEqual([{ store_name: 'Nile Vet Supplies', status: 'active', is_platform: false }]);
    expect(
      await master(
        'select language_code, name from analytics.product_names where product_id = $1 order by language_code',
        [amoxi.id],
      ),
    ).toEqual([
      { language_code: 'ar', name: 'Amoxicillin بالعربية' },
      { language_code: 'en', name: 'Amoxicillin' },
    ]);
  });

  it('fills each step once, keeps who cancelled and never goes back to an older status', async () => {
    for (const [action, version] of [
      ['accept', 1],
      ['ship', 2],
      ['deliver', 3],
    ] as const) {
      await step(nile.id, nileOrder.id, action, version);
    }
    const cancelled = await request(server())
      .post(`/v1/organizations/${clinic.id}/orders/${deltaOrder.id}/cancel`)
      .set(bearer(clinicOwner))
      .send({ version: 1 });
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200);

    await archive();
    expect((await projector.runDue()).failed).toBe(0);
    const delivered = await orderFact(nileOrder.id);
    expect(delivered).toMatchObject({ status: 'delivered', status_sequence: '4' });
    expect(delivered?.accepted_at).toEqual(await changedAt(nileOrder.id, 'accepted'));
    expect(delivered?.shipped_at).toEqual(await changedAt(nileOrder.id, 'shipped'));
    expect(delivered?.delivered_at).toEqual(await changedAt(nileOrder.id, 'delivered'));
    expect(await orderFact(deltaOrder.id)).toMatchObject({
      status: 'cancelled',
      cancelled_by: 'buyer',
      cancelled_at: await changedAt(deltaOrder.id, 'cancelled'),
    });

    // Projected again, as a replay would, the placing and the acceptance change nothing.
    await master(
      `update analytics.domain_events set projected_at = null
        where aggregate_id = $1 and event_type in ('orders.OrderPlaced', 'orders.OrderAccepted')`,
      [nileOrder.id],
    );
    expect(await projector.runDue()).toEqual({ projected: 2, failed: 0, skipped: 0 });
    expect(await orderFact(nileOrder.id)).toEqual(delivered);
    const [lines] = await master<{ count: number }>(
      'select count(*)::integer as count from analytics.order_line_facts where order_id = $1',
      [nileOrder.id],
    );
    expect(lines?.count).toBe(2);
  });

  it('waits for an order it has not seen, tells Sentry after the last try and projects it on a replay', async () => {
    const late = orderOf(
      await placeOrders([{ offerId: nileVitamin.id, quantity: 1 }], [nile.id]),
      nile.id,
    );
    await step(nile.id, late.id, 'accept', 1);

    // The acceptance reaches Analytics before the order: it cannot be projected yet.
    expect(
      await archive(
        (event) => event.type === 'orders.OrderAccepted' && event.aggregateId === late.id,
      ),
    ).toBe(1);
    expect(await projector.runDue()).toEqual({ projected: 0, failed: 1, skipped: 0 });
    const archiveRow = async () => {
      const [row] = await master<ArchiveRow>(
        `select event_id, attempts, last_error, projected_at,
                extract(epoch from next_attempt_at - now())::float8 as wait_seconds
           from analytics.domain_events where aggregate_id = $1 and event_type = 'orders.OrderAccepted'`,
        [late.id],
      );
      if (row === undefined) throw new Error('the acceptance is not archived');
      return row;
    };
    const waiting = await archiveRow();
    expect(waiting).toMatchObject({
      attempts: 1,
      projected_at: null,
      last_error: `ProjectionNotReadyError: Order ${late.id} is not projected yet`,
    });
    // The next try comes 5 seconds later: a run before then leaves it.
    expect(waiting.wait_seconds).toBeGreaterThan(3);
    expect(waiting.wait_seconds).toBeLessThanOrEqual(5);
    expect(await projector.runDue()).toEqual({ projected: 0, failed: 0, skipped: 0 });
    expect(reporter.reports).toEqual([]);

    // Its last try fails too: Sentry hears of it once, and the event waits for a replay.
    await master(
      'update analytics.domain_events set attempts = 9, next_attempt_at = now() where event_id = $1',
      [waiting.event_id],
    );
    expect(await projector.runDue()).toEqual({ projected: 0, failed: 1, skipped: 0 });
    expect(reporter.reports).toHaveLength(1);
    expect(reporter.reports[0]?.context).toEqual({ kind: 'analytics.project' });
    expect(reporter.reports[0]?.error).toMatchObject({ name: 'ProjectionNotReadyError' });

    // The order arrives and is projected; the acceptance stays failed.
    await archive();
    expect((await projector.runDue()).failed).toBe(0);
    expect(await orderFact(late.id)).toMatchObject({ status: 'placed', accepted_at: null });
    expect((await archiveRow()).attempts).toBe(10);

    const status = await analyticsStatus(ops);
    expect(status.status, JSON.stringify(status.body)).toBe(200);
    expect(status.body as StatusBody).toMatchObject({
      waiting: 0,
      failed: 1,
      oldestWaitingAt: null,
      failures: [
        {
          eventId: waiting.event_id,
          eventType: 'orders.OrderAccepted',
          attempts: 10,
          lastError: `ProjectionNotReadyError: Order ${late.id} is not projected yet`,
        },
      ],
    });
    expect((await analyticsStatus(nileOwner)).status).toBe(403);

    // Admins replay; the projector is asked for at once, one run however often they ask.
    expect((await replay(ops)).status).toBe(403);
    const queue = app.get(Queues).get(AnalyticsJobs.PROJECT_QUEUE);
    const dedupId = `${AnalyticsJobs.PROJECT_QUEUE}.replay`;
    try {
      const replayed = await replay(admin);
      expect(replayed.status, JSON.stringify(replayed.body)).toBe(202);
      expect(replayed.body).toEqual({ replayed: 1 });
      expect(await queue.getDeduplicationJobId(dedupId)).not.toBeNull();
      expect((await replay(admin)).body).toEqual({ replayed: 0 });
      const queued = await queue.getJobs(['waiting', 'prioritized', 'delayed']);
      expect(queued.filter((job) => job.name === 'replay')).toHaveLength(1);
    } finally {
      // No worker runs in these tests: the job only waits. Leave the queue as it was.
      await queue.drain(true);
      await queue.removeDeduplicationKey(dedupId);
    }
    expect(await projector.runDue()).toEqual({ projected: 1, failed: 0, skipped: 0 });
    expect(await orderFact(late.id)).toMatchObject({
      status: 'accepted',
      accepted_at: await changedAt(late.id, 'accepted'),
    });
    expect(await archiveRow()).toMatchObject({ last_error: null, wait_seconds: null });
    expect(
      await analyticsStatus(ops).then((response) => response.body as StatusBody),
    ).toMatchObject({
      waiting: 0,
      failed: 0,
      failures: [],
    });
  });

  it('shows a store its own sales and top products, in the reader’s language, and nobody else', async () => {
    // The delivered order closes once the claim window is over.
    expect(await app.get(OrderDeadlines).closeDue(new Date(Date.now() + 7 * DAY + HOUR))).toBe(1);
    await archive();
    expect((await projector.runDue()).failed).toBe(0);
    const closed = await orderFact(nileOrder.id);
    expect(closed).toMatchObject({ status: 'closed', status_sequence: '5' });
    expect(closed?.closed_at).toEqual(await changedAt(nileOrder.id, 'closed'));
    expect(closed?.delivered_at).toEqual(await changedAt(nileOrder.id, 'delivered'));

    const today = cairoDay(new Date());
    const path = `/v1/sellers/${nile.id}/reports/sales`;
    const sales = await report(path, nileOwner);
    expect(sales.status, JSON.stringify(sales.body)).toBe(200);
    const body = sales.body as SalesBody;
    expect(body.period).toEqual({ from: addDays(today, -29), to: today });
    expect(body.days).toHaveLength(30);
    // Two orders placed today (374.90 and 37.45 of lines); the first closed with 18.75 of commission.
    const totals = {
      orders: 2,
      gmv: '412.35',
      closedOrders: 1,
      netSales: '374.90',
      commission: '18.75',
    };
    expect(body.totals).toEqual({ ...totals, averageOrderValue: '206.18' });
    expect(body.days.at(-1)).toEqual({ day: today, ...totals });
    expect(body.days[0]).toEqual({
      day: addDays(today, -29),
      orders: 0,
      gmv: '0.00',
      closedOrders: 0,
      netSales: '0.00',
      commission: '0.00',
    });
    // Staff read the same report; a cancelled order still counts as placed.
    const staffView = await report(`/v1/admin/sellers/${nile.id}/reports/sales`, ops);
    expect(staffView.status).toBe(200);
    expect(staffView.body).toEqual(body);
    const deltaSales = await report(
      `/v1/sellers/${delta.id}/reports/sales`,
      deltaOwner,
      `?from=${today}`,
    );
    expect((deltaSales.body as SalesBody).totals).toEqual({
      orders: 1,
      gmv: '120.00',
      averageOrderValue: '120.00',
      closedOrders: 0,
      netSales: '0.00',
      commission: '0.00',
    });

    // Two views of the Amoxicillin page (the beacon), counted once the worker flushes them.
    for (let seen = 0; seen < 2; seen += 1) {
      const response = await request(server())
        .post('/v1/product-views')
        .set('User-Agent', BROWSER)
        .send({ productId: amoxi.id });
      expect(response.status).toBe(204);
    }
    expect(await app.get(ViewFlush).run()).toMatchObject({ views: 2, droppedViews: 0 });

    const products = await report(`/v1/sellers/${nile.id}/reports/products`, nileOwner, '?lang=en');
    expect(products.status, JSON.stringify(products.body)).toBe(200);
    expect((products.body as TopProductsBody).products).toEqual([
      {
        productId: amoxi.id,
        name: 'Amoxicillin',
        language: 'en',
        orders: 1,
        quantity: 3,
        gmv: '300.00',
        views: 2,
      },
      {
        productId: vitamin.id,
        name: 'Vitamin E',
        language: 'en',
        orders: 2,
        quantity: 3,
        gmv: '112.35',
        views: 0,
      },
    ]);
    const arabic = await report(`/v1/sellers/${nile.id}/reports/products`, nileOwner, '?limit=1');
    expect((arabic.body as TopProductsBody).products).toEqual([
      expect.objectContaining({ name: 'Amoxicillin بالعربية', language: 'ar' }),
    ]);

    // Another store's team, a stranger and an unknown store see nothing; sellers never use the desk.
    expect((await report(path, deltaOwner)).status).toBe(404);
    expect((await report(path, stranger)).status).toBe(404);
    expect((await report(`/v1/admin/sellers/${randomUUID()}/reports/sales`, ops)).status).toBe(404);
    expect((await report(`/v1/admin/sellers/${nile.id}/reports/sales`, nileOwner)).status).toBe(
      403,
    );

    // A period starts on or before its end and covers at most 366 days.
    const backwards = await report(path, nileOwner, `?from=${today}&to=${addDays(today, -1)}`);
    expect(backwards.status).toBe(422);
    expect(backwards.body as ProblemBody).toMatchObject({
      code: 'analytics.invalid_period',
      params: { maxDays: 366 },
    });
    expect(
      (await report(path, nileOwner, `?from=${addDays(today, -366)}&to=${today}`)).status,
    ).toBe(422);
    expect((await report(path, nileOwner, '?from=2026-02-30')).status).toBe(422);
    const tooMany = await report(`/v1/sellers/${nile.id}/reports/products`, nileOwner, '?limit=51');
    expect(tooMany.status).toBe(422);
    expect((tooMany.body as ProblemBody).code).toBe('common.validation_failed');
  });

  it('agrees with Orders and Commission to the piastre, and records and reports a gap', async () => {
    const check = app.get(NightlyCheck);
    const today = cairoDay(new Date());
    expect(await check.placed(today)).toEqual({
      checkKind: 'placed_orders',
      period: today,
      checked: 2,
      gaps: [],
    });
    expect(await check.closed(today)).toEqual({
      checkKind: 'closed_orders',
      period: today,
      checked: 1,
      gaps: [],
    });

    // The month's statement takes the closed order's lines.
    await deliverClosings();
    const [closing] = await master<{ created_at: Date }>(
      "select created_at from orders.status_changes where order_id = $1 and to_status = 'closed'",
      [nileOrder.id],
    );
    const month = cairoMonth(closing?.created_at ?? new Date());
    const issued = await app
      .get(StatementRun)
      .issue(nile.id, month, new Date(`${nextMonth(month)}-01T10:00:00Z`));
    if (issued.kind !== 'issued') throw new Error(`no statement: ${issued.kind}`);
    await archive();
    expect((await projector.runDue()).failed).toBe(0);
    expect(
      await master('select statement_id from analytics.order_line_facts where order_id = $1', [
        nileOrder.id,
      ]),
    ).toEqual([{ statement_id: issued.statement.id }, { statement_id: issued.statement.id }]);
    expect(await check.billed(month)).toEqual({
      checkKind: 'statements',
      period: month,
      checked: 1,
      gaps: [],
    });

    // A fact that went wrong shows as a gap, with both numbers.
    await master(
      'update analytics.order_facts set lines_total = lines_total + 1 where order_id = $1',
      [nileOrder.id],
    );
    await master(
      'update analytics.order_line_facts set commission_amount = commission_amount + 0.01 where order_id = $1 and quantity = 3',
      [nileOrder.id],
    );
    expect((await check.closed(today)).gaps).toEqual([
      { sellerId: nile.id, field: 'linesTotal', expected: '374.90', found: '375.90' },
    ]);
    expect((await check.billed(month)).gaps).toEqual([
      {
        sellerId: nile.id,
        statementId: issued.statement.id,
        field: 'commissionTotal',
        expected: '18.75',
        found: '18.76',
      },
    ]);

    // The nightly run checks the day before and the month before, keeps each check and tells Sentry
    // of the one with gaps. Run it on the 1st of the next month, when the statement is due.
    reporter.reports.length = 0;
    const runAt = new Date(`${nextMonth(month)}-01T10:00:00Z`);
    const results = await check.run(runAt);
    expect(results.map((result) => [result.checkKind, result.period])).toEqual([
      ['placed_orders', addDays(cairoDay(runAt), -1)],
      ['closed_orders', addDays(cairoDay(runAt), -1)],
      ['statements', month],
    ]);
    expect(reporter.reports).toEqual([
      {
        error: expect.objectContaining({
          message: `Analytics differs from its source on statements ${month}: 1 gap(s)`,
        }) as unknown,
        context: { kind: 'analytics.reconcile' },
      },
    ]);
    const status = (await analyticsStatus(ops)).body as StatusBody;
    expect(status.checks.map((run) => run.checkKind)).toEqual([
      'closed_orders',
      'placed_orders',
      'statements',
    ]);
    expect(status.checks.find((run) => run.checkKind === 'statements')).toMatchObject({
      period: month,
      checked: 1,
      gaps: [
        {
          sellerId: nile.id,
          statementId: issued.statement.id,
          field: 'commissionTotal',
          expected: '18.75',
          found: '18.76',
        },
      ],
    });
  });

  it('waits to project a statement until every order line it bills is projected', async () => {
    const [statement] = await master<{ statement_id: string }>(
      'select statement_id from analytics.statement_facts',
    );
    if (statement === undefined) throw new Error('no statement is projected');
    const billed = () =>
      master<{ order_line_id: string; statement_id: string | null }>(
        'select order_line_id, statement_id from analytics.order_line_facts where order_id = $1 order by order_line_id',
        [nileOrder.id],
      );
    const lines = await billed();
    expect(lines.map((line) => line.statement_id)).toEqual([
      statement.statement_id,
      statement.statement_id,
    ]);
    // As if the statement reached Analytics before one of the lines it bills: undo both.
    await master(
      'update analytics.order_line_facts set statement_id = null where statement_id = $1',
      [statement.statement_id],
    );
    await master('delete from analytics.statement_facts where statement_id = $1', [
      statement.statement_id,
    ]);
    const [missing] = await master<{ row: Record<string, unknown> }>(
      'select row_to_json(line) as row from analytics.order_line_facts line where order_line_id = $1',
      [lines[0]?.order_line_id],
    );
    await master('delete from analytics.order_line_facts where order_line_id = $1', [
      lines[0]?.order_line_id,
    ]);
    const issuedRow = async () => {
      const [row] = await master<ArchiveRow>(
        `select event_id, attempts, last_error, projected_at, null::float8 as wait_seconds
           from analytics.domain_events
          where event_type = 'commission.SettlementIssued' and aggregate_id = $1`,
        [statement.statement_id],
      );
      if (row === undefined) throw new Error('the statement is not archived');
      return row;
    };
    await master(
      'update analytics.domain_events set projected_at = null, attempts = 0, last_error = null, next_attempt_at = now() where event_id = $1',
      [(await issuedRow()).event_id],
    );

    expect(await projector.runDue()).toEqual({ projected: 0, failed: 1, skipped: 0 });
    expect(await issuedRow()).toMatchObject({
      attempts: 1,
      projected_at: null,
      last_error: `ProjectionNotReadyError: Statement ${statement.statement_id} bills order lines not projected yet`,
    });
    expect(
      await master('select 1 from analytics.statement_facts where statement_id = $1', [
        statement.statement_id,
      ]),
    ).toEqual([]);

    // The line arrives; the next try projects the statement and links both lines.
    await master(
      'insert into analytics.order_line_facts select * from json_populate_record(null::analytics.order_line_facts, $1::json)',
      [JSON.stringify(missing?.row)],
    );
    await master('update analytics.domain_events set next_attempt_at = now() where event_id = $1', [
      (await issuedRow()).event_id,
    ]);
    expect(await projector.runDue()).toEqual({ projected: 1, failed: 0, skipped: 0 });
    expect((await billed()).map((line) => line.statement_id)).toEqual([
      statement.statement_id,
      statement.statement_id,
    ]);
  });

  it('counts a merged duplicate under the product that stays at the end of the chain, each order once', async () => {
    // Vitamin E went into a product that was itself merged into Amoxicillin later.
    const middle = randomUUID();
    await master(
      "insert into analytics.products (product_id, status, deleted, merged_into_id, source_sequence) values ($1, 'published', true, $2, 1)",
      [middle, amoxi.id],
    );
    await master(
      'update analytics.products set merged_into_id = $1, deleted = true where product_id = $2',
      [middle, vitamin.id],
    );
    try {
      const [label] = await master<{ survivor_id: string }>(
        'select survivor_id from analytics.product_labels where product_id = $1',
        [vitamin.id],
      );
      expect(label?.survivor_id).toBe(amoxi.id);
      const products = await report(
        `/v1/sellers/${nile.id}/reports/products`,
        nileOwner,
        '?lang=en',
      );
      expect(products.status, JSON.stringify(products.body)).toBe(200);
      // The order with both products counts once: two orders, six packs.
      expect((products.body as TopProductsBody).products).toEqual([
        {
          productId: amoxi.id,
          name: 'Amoxicillin',
          language: 'en',
          orders: 2,
          quantity: 6,
          gmv: '412.35',
          views: 2,
        },
      ]);
    } finally {
      await master(
        'update analytics.products set merged_into_id = null, deleted = false where product_id = $1',
        [vitamin.id],
      );
      await master('delete from analytics.products where product_id = $1', [middle]);
    }
  });

  it('deletes projected events after 25 months and keeps the facts', async () => {
    const retention = app.get(ArchiveRetention);
    const [before] = await master<{ events: number; orders: number }>(
      `select (select count(*)::integer from analytics.domain_events) as events,
              (select count(*)::integer from analytics.order_facts) as orders`,
    );
    expect(await retention.run(new Date())).toMatchObject({ archived: 0 });
    expect(await retention.run(new Date(Date.now() + 26 * 31 * DAY))).toMatchObject({
      archived: before?.events,
    });
    expect(
      await master<{ events: number; orders: number }>(
        `select (select count(*)::integer from analytics.domain_events) as events,
                (select count(*)::integer from analytics.order_facts) as orders`,
      ),
    ).toEqual([{ events: 0, orders: before?.orders }]);
  });
});
