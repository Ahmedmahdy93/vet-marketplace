import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { type Language, localeTag } from '@vet/i18n';
import { formatPrice, Money } from '@vet/money';
import type { Job } from 'bullmq';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/create-app.js';
import { StatementRun } from '../../src/modules/commission/application/statement-run.js';
import {
  cairoMonth,
  nextMonth,
  previousMonth,
} from '../../src/modules/commission/domain/statement.js';
import { OnOrderClosed } from '../../src/modules/commission/infrastructure/on-order-closed.js';
import { OnSellerApproved } from '../../src/modules/commission/infrastructure/on-seller-approved.js';
import { BullStatementQueue } from '../../src/modules/commission/infrastructure/statement-jobs.js';
import { NOTIFIED_EVENTS } from '../../src/modules/notifications/domain/triggers.js';
import { OnSellerChanged } from '../../src/modules/offers/infrastructure/on-seller-changed.js';
import { OrderDeadlines } from '../../src/modules/orders/application/order-deadlines.js';
import { deliveryJobId, type DomainEvent, EventConsumers } from '../../src/shared/events/index.js';
import { Queues } from '../../src/shared/jobs/index.js';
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

interface StatementBody {
  id: string;
  sellerId: string;
  sellerName: string;
  month: string;
  lineCount: number;
  salesTotal: string;
  commissionTotal: string;
  adjustmentsTotal: string;
  vatPercent: string | null;
  vatAmount: string;
  totalDue: string;
  dueDate: string;
  status: string;
  issuedAt: string;
  version: number;
}

interface StatementLineBody {
  orderLineId: string;
  orderId: string;
  orderNumber: string;
  productId: string;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
  commissionPercent: string;
  commissionAmount: string;
  commissionSource: { kind: string; id: string | null };
  deliveredAt: string;
  closedAt: string;
}

interface StatementDetailBody extends StatementBody {
  lines: StatementLineBody[];
}

interface StatementPageBody {
  items: StatementBody[];
  nextCursor: string | null;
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

interface MessageRow {
  user_id: string;
  channel: string;
  template_key: string;
  status: string;
  skip_reason: string | null;
  subject: string | null;
  body: string | null;
  language_code: string;
}

const OUTBOX_COLUMNS =
  'id, event_type, schema_version, aggregate_type, aggregate_id, sequence_number, payload, actor, request_context, occurred_at';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

const storeApplication = {
  name: 'Grepti Store',
  legalName: 'Grepti LLC',
  commercialRegisterNumber: '111111',
  taxNumber: '111222333',
  regionCode: 'EG-C',
  city: 'Cairo',
  addressLine: '1 Platform Street',
  isPlatform: true,
};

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

const price = (amount: string, language: Language) => formatPrice(Money.of(amount), language);

/** A month as the messages write it, "December 2026" or "ديسمبر 2026". */
const monthWords = (month: string, language: Language) =>
  new Intl.DateTimeFormat(localeTag(language), {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${month}-01T00:00:00Z`));

/** A day as the messages write it, "January 11, 2027" or "11 يناير 2027". */
const dayWords = (day: string, language: Language) =>
  new Intl.DateTimeFormat(localeTag(language), {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));

/** Noon on the 1st of the month after `month`, in Cairo too: the month has ended. */
const dayAfter = (month: string) => new Date(`${nextMonth(month)}-01T10:00:00Z`);

describe('settlement statements: the lines of closed orders, the monthly run and the reads', () => {
  let database: TestDatabase;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  const password = 'correct horse battery staple';
  let admin: SessionBody;
  let ops: SessionBody;
  let clinicOwner: SessionBody;
  let nileOwner: SessionBody;
  let nileMember: SessionBody;
  let deltaOwner: SessionBody;
  let stranger: SessionBody;
  let store: Versioned;
  let nile: Versioned;
  let delta: Versioned;
  let amoxi: Versioned;
  let vitamin: Versioned;
  let nileAmoxi: Versioned;
  let nileVitamin: Versioned;
  let deltaAmoxi: Versioned;
  let storeVitamin: Versioned;
  let clinic: { id: string };
  let cairo: { id: string };
  let run: StatementRun;
  let deadlines: OrderDeadlines;
  /** The Cairo month the first orders closed in, and the statements issued for it. */
  let month: string;
  let nileStatement: StatementBody;
  let deltaStatement: StatementBody;
  let lateStatement: StatementBody;
  /** Events each consumer was handed, as the worker would hand them once. */
  const handed = new Map<string, Set<string>>();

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
    options: { staffRole?: string; language?: string } = {},
  ): Promise<SessionBody> {
    expect(
      (await request(server()).post('/v1/auth/sign-up').send({ identifier, password })).status,
    ).toBe(202);
    let session = await signIn(identifier);
    if (options.staffRole !== undefined) {
      await master('insert into identity.staff_roles (user_id, role) values ($1, $2)', [
        session.user.id,
        options.staffRole,
      ]);
      session = await signIn(identifier);
    }
    if (options.language !== undefined) {
      const changed = await request(server())
        .patch('/v1/me')
        .set(bearer(session))
        .send({ preferredLanguage: options.language });
      expect(changed.status, JSON.stringify(changed.body)).toBe(200);
    }
    return session;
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

  /** Hands every event of the tables the consumer has not seen yet to it, oldest first; answers them. */
  async function deliver(
    consumer: string,
    tables: readonly string[],
    types: readonly string[],
  ): Promise<DomainEvent[]> {
    const seen = handed.get(consumer) ?? new Set<string>();
    handed.set(consumer, seen);
    const events: DomainEvent[] = [];
    for (const table of tables) {
      const rows = await master<OutboxRow>(
        `select ${OUTBOX_COLUMNS} from ${table} where event_type = any($1) order by occurred_at, sequence_number`,
        [types],
      );
      for (const row of rows) {
        if (seen.has(row.id)) continue;
        const event = toEvent(row);
        await app.get(EventConsumers).process(consumer, {
          id: deliveryJobId(event.id, consumer),
          data: event,
        } as unknown as Job);
        seen.add(row.id);
        events.push(event);
      }
    }
    return events;
  }

  /** Hands the order closings to Commission, as the worker would. */
  const deliverClosings = () =>
    deliver('commission', ['orders.outbox_events'], ['orders.OrderClosed']);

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

  async function openSeller(id: string, fee: string): Promise<Versioned> {
    const zoned = await request(server())
      .put(`/v1/admin/sellers/${id}/delivery-zones`)
      .set(bearer(admin))
      .send({
        zones: [{ regionCode: 'EG-C', mode: 'self', fee }],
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

  async function apply(owner: SessionBody, application: object): Promise<string> {
    const applied = await request(server())
      .post('/v1/sellers')
      .set(bearer(owner))
      .send(application);
    expect(applied.status, JSON.stringify(applied.body)).toBe(201);
    return (applied.body as Versioned).id;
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

  async function offer(path: string, who: SessionBody, body: object): Promise<Versioned> {
    const response = await request(server()).post(path).set(bearer(who)).send(body);
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return response.body as Versioned;
  }

  async function changeSettings(change: Record<string, unknown>): Promise<void> {
    const current = await request(server()).get('/v1/admin/settings').set(bearer(admin));
    expect(current.status).toBe(200);
    const response = await request(server())
      .put('/v1/admin/settings')
      .set(bearer(admin))
      .send({ version: (current.body as { version: number }).version, ...change });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
  }

  /** Fills the clinic's cart and checks it out, cash on delivery; answers each seller's order. */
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

  /** Accepts, ships and delivers an order as the seller's team. */
  async function deliverAsSeller(sellerId: string, orderId: string, who: SessionBody) {
    for (const [step, version] of [
      ['accept', 1],
      ['ship', 2],
      ['deliver', 3],
    ] as const) {
      const response = await request(server())
        .post(`/v1/sellers/${sellerId}/orders/${orderId}/${step}`)
        .set(bearer(who))
        .send({ version });
      expect(response.status, `${step}: ${JSON.stringify(response.body)}`).toBe(200);
    }
  }

  /** Accepts, ships and delivers an order of the platform's own store as staff. */
  async function deliverAsStaff(orderId: string) {
    for (const [status, version] of [
      ['accepted', 1],
      ['shipped', 2],
      ['delivered', 3],
    ] as const) {
      const response = await request(server())
        .post(`/v1/admin/orders/${orderId}/status`)
        .set(bearer(ops))
        .send({ version, status, reason: 'Own stock, handled by the order manager' });
      expect(response.status, `${status}: ${JSON.stringify(response.body)}`).toBe(200);
    }
  }

  /** Closes every order delivered more than the claim window (7 days) ago. */
  const closeDelivered = () => deadlines.closeDue(new Date(Date.now() + 7 * DAY + HOUR));

  async function recordedLines(sellerId: string) {
    return master<{
      order_line_id: string;
      order_number: string;
      quantity: number;
      line_total: string;
      commission_amount: string;
      statement_id: string | null;
      closed_at: Date;
    }>(
      `select order_line_id, order_number, quantity, line_total::text, commission_amount::text, statement_id, closed_at
         from commission.statement_lines where seller_id = $1 order by quantity`,
      [sellerId],
    );
  }

  const sellerList = (sellerId: string, who: SessionBody, query = '') =>
    request(server()).get(`/v1/sellers/${sellerId}/statements${query}`).set(bearer(who));
  const sellerDetail = (sellerId: string, statementId: string, who: SessionBody) =>
    request(server()).get(`/v1/sellers/${sellerId}/statements/${statementId}`).set(bearer(who));
  const desk = (query: string, who = ops) =>
    request(server()).get(`/v1/admin/statements${query}`).set(bearer(who));
  const queueRun = (body: object, who = admin) =>
    request(server()).post('/v1/admin/statements/runs').set(bearer(who)).send(body);

  beforeAll(async () => {
    database = await createTestDatabase();
    process.env.AUTH_TOKEN_SECRET = 'a-test-secret-that-is-long-enough-for-hs256';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
    run = app.get(StatementRun);
    deadlines = app.get(OrderDeadlines);
    admin = await signUp('admin@statements-test.eg', { staffRole: 'admin' });
    ops = await signUp('ops@statements-test.eg', { staffRole: 'ops' });
    clinicOwner = await signUp('clinic@statements-test.eg');
    nileOwner = await signUp('nile@statements-test.eg');
    nileMember = await signUp('packer@statements-test.eg', { language: 'en' });
    deltaOwner = await signUp('delta@statements-test.eg', { language: 'en' });
    stranger = await signUp('stranger@statements-test.eg');

    // No launch promotion here: approval opens the default 5% for every category at once.
    await changeSettings({ promoMonths: 0 });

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

    const createdStore = await request(server())
      .post('/v1/admin/sellers')
      .set(bearer(admin))
      .send(storeApplication);
    expect(createdStore.status, JSON.stringify(createdStore.body)).toBe(201);
    store = await openSeller((createdStore.body as Versioned).id, '25');
    nile = await openSeller(await apply(nileOwner, nileApplication), '15');
    delta = await openSeller(await apply(deltaOwner, deltaApplication), '20');
    await master(
      "insert into sellers.members (seller_id, user_id, role) values ($1, $2, 'member')",
      [nile.id, nileMember.user.id],
    );
    // Delta agreed 8% on every category from now on.
    const agreed = await request(server())
      .post(`/v1/admin/sellers/${delta.id}/commission/agreements`)
      .set(bearer(admin))
      .send({ commissionPercent: '8.00', reason: 'Negotiated rate' });
    expect(agreed.status, JSON.stringify(agreed.body)).toBe(201);

    nileAmoxi = await offer(`/v1/sellers/${nile.id}/offers`, nileOwner, {
      productId: amoxi.id,
      unitPrice: '100',
      onHand: 100,
    });
    nileVitamin = await offer(`/v1/sellers/${nile.id}/offers`, nileOwner, {
      productId: vitamin.id,
      unitPrice: '37.45',
      onHand: 100,
    });
    deltaAmoxi = await offer(`/v1/sellers/${delta.id}/offers`, deltaOwner, {
      productId: amoxi.id,
      unitPrice: '120',
      onHand: 100,
    });
    storeVitamin = await offer(`/v1/admin/sellers/${store.id}/offers`, admin, {
      productId: vitamin.id,
      unitPrice: '50',
      onHand: 20,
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
  });

  it('records the lines of a closed order with the commission the order froze, never the own store’s', async () => {
    const orders = await placeOrders(
      [
        { offerId: nileAmoxi.id, quantity: 3 },
        { offerId: nileVitamin.id, quantity: 2 },
        { offerId: deltaAmoxi.id, quantity: 1 },
        { offerId: storeVitamin.id, quantity: 1 },
      ],
      [nile.id, delta.id, store.id],
    );
    const nileOrder = orders.get(nile.id);
    const deltaOrder = orders.get(delta.id);
    const ownOrder = orders.get(store.id);
    if (nileOrder === undefined || deltaOrder === undefined || ownOrder === undefined) {
      throw new Error('an order is missing');
    }
    await deliverAsSeller(nile.id, nileOrder.id, nileOwner);
    await deliverAsSeller(delta.id, deltaOrder.id, deltaOwner);
    await deliverAsStaff(ownOrder.id);

    // Delivered orders wait out the claim window: nothing to record before they close.
    expect(await closeDelivered()).toBe(3);
    const closings = await deliverClosings();
    expect(closings).toHaveLength(3);

    // The closing carries when the order was delivered and its lines as the order froze them.
    const nileClosing = closings.find((event) => event.aggregateId === nileOrder.id);
    const delivered = await master<{ created_at: Date }>(
      "select created_at from orders.status_changes where order_id = $1 and to_status = 'delivered'",
      [nileOrder.id],
    );
    const nileLines = await master<{ id: string; product_id: string }>(
      'select id, product_id from orders.order_lines where order_id = $1',
      [nileOrder.id],
    );
    const amoxiLine = nileLines.find((line) => line.product_id === amoxi.id);
    const vitaminLine = nileLines.find((line) => line.product_id === vitamin.id);
    const terms = await master<{ id: string }>(
      'select id from commission.agreements where seller_id = $1',
      [nile.id],
    );
    expect(nileClosing?.payload).toMatchObject({
      orderId: nileOrder.id,
      number: nileOrder.number,
      sellerId: nile.id,
      sellerIsPlatform: false,
      status: 'closed',
      deliveredAt: delivered[0]?.created_at.toISOString(),
    });
    expect(
      (nileClosing?.payload.lines as Record<string, unknown>[]).toSorted((a, b) =>
        String(a.unitPrice).localeCompare(String(b.unitPrice)),
      ),
    ).toEqual([
      {
        lineId: amoxiLine?.id,
        productId: amoxi.id,
        quantity: 3,
        unitPrice: '100.00',
        lineTotal: '300.00',
        commissionPercent: '5.00',
        commissionAmount: '15.00',
        commissionSource: { kind: 'agreement', id: terms[0]?.id },
      },
      {
        lineId: vitaminLine?.id,
        productId: vitamin.id,
        quantity: 2,
        unitPrice: '37.45',
        lineTotal: '74.90',
        commissionPercent: '5.00',
        commissionAmount: '3.75',
        commissionSource: { kind: 'agreement', id: terms[0]?.id },
      },
    ]);

    // Commission keeps the marketplace sellers' lines, waiting on no statement yet.
    const nileRecorded = await recordedLines(nile.id);
    expect(
      nileRecorded.map((line) => [
        line.order_number,
        line.quantity,
        line.line_total,
        line.commission_amount,
        line.statement_id,
      ]),
    ).toEqual([
      [nileOrder.number, 2, '74.90000', '3.75000', null],
      [nileOrder.number, 3, '300.00000', '15.00000', null],
    ]);
    expect(nileRecorded[0]?.closed_at.toISOString()).toBe(nileClosing?.payload.changedAt);
    expect(
      (await recordedLines(delta.id)).map((line) => [line.line_total, line.commission_amount]),
    ).toEqual([['120.00000', '9.60000']]);
    // The platform collects its own store's sales itself: no lines, and never a statement.
    expect(await recordedLines(store.id)).toEqual([]);

    // A closing handed over again records nothing new.
    if (nileClosing === undefined) throw new Error('no closing of the Nile order');
    await app.get(OnOrderClosed).handle(nileClosing);
    expect(await recordedLines(nile.id)).toHaveLength(2);

    month = cairoMonth(nileRecorded[0]?.closed_at ?? new Date());
  });

  it('queues one job per seller with lines waiting, once while it waits', async () => {
    const queue = app.get(Queues).get(BullStatementQueue.QUEUE);
    const keys = [nile.id, delta.id].map((sellerId) => `settlement-${sellerId}-${month}`);
    try {
      expect(await run.queueMonth(month, dayAfter(month))).toEqual({ month, sellers: 2 });
      const jobIds = await Promise.all(keys.map((key) => queue.getDeduplicationJobId(key)));
      expect(jobIds.every((jobId) => jobId !== null)).toBe(true);
      const jobs = await Promise.all(jobIds.map((jobId) => queue.getJob(jobId ?? '')));
      expect(jobs.map((job) => job?.data)).toEqual([
        expect.objectContaining({ sellerId: nile.id, month }),
        expect.objectContaining({ sellerId: delta.id, month }),
      ]);
      // Queued again while the jobs wait: the same jobs, no new ones.
      expect(await run.queueMonth(month, dayAfter(month))).toEqual({ month, sellers: 2 });
      expect(await Promise.all(keys.map((key) => queue.getDeduplicationJobId(key)))).toEqual(
        jobIds,
      );
      const waiting = (await queue.getJobs(['waiting', 'prioritized', 'delayed'])).filter((job) =>
        [nile.id, delta.id].includes((job.data as { sellerId: string }).sellerId),
      );
      expect(waiting).toHaveLength(2);
      // The month is not over until it ends in Cairo.
      await expect(run.queueMonth(month, new Date())).rejects.toMatchObject({
        code: 'commission.month_not_over',
      });
    } finally {
      // No worker runs in these tests: the jobs only wait. Leave the queue as it was.
      await queue.drain(true);
      for (const key of keys) await queue.removeDeduplicationKey(key);
    }

    // Staff queue a month again through the API: admins only, and only a month that has ended.
    expect((await queueRun({ month: previousMonth(month) }, ops)).status).toBe(403);
    const running = await queueRun({ month: cairoMonth(new Date()) });
    expect(running.status).toBe(422);
    expect(running.body as ProblemBody).toMatchObject({
      code: 'commission.month_not_over',
      params: { month: cairoMonth(new Date()) },
    });
    const malformed = await queueRun({ month: '2026-13' });
    expect(malformed.status).toBe(422);
    expect((malformed.body as ProblemBody).code).toBe('common.validation_failed');
    // Every line waiting closed in a later month than the last one, so nobody is queued for it.
    const earlier = previousMonth(cairoMonth(new Date()));
    const queued = await queueRun({ month: earlier });
    expect(queued.status, JSON.stringify(queued.body)).toBe(202);
    expect(queued.body).toEqual({ month: earlier, sellers: 0 });
  });

  it('issues each seller’s statement once, with VAT on the commission and the due date', async () => {
    const issueAt = dayAfter(month);
    const due = `${nextMonth(month)}-11`;
    await expect(
      run.issue(nile.id, month, new Date(`${month}-15T10:00:00Z`)),
    ).rejects.toMatchObject({ code: 'commission.month_not_over' });
    expect(await run.issue(store.id, month, issueAt)).toEqual({ kind: 'not_billed' });
    expect(await run.issue(randomUUID(), month, issueAt)).toEqual({ kind: 'not_billed' });
    expect(await run.issue(nile.id, previousMonth(month), issueAt)).toEqual({
      kind: 'nothing_to_bill',
    });

    const issued = await run.issue(nile.id, month, issueAt);
    expect(issued.kind).toBe('issued');
    const detail = await request(server())
      .get(`/v1/admin/statements/${'statement' in issued ? issued.statement.id : ''}`)
      .set(bearer(ops));
    expect(detail.status, JSON.stringify(detail.body)).toBe(200);
    const body = detail.body as StatementDetailBody;
    // 300.00 at 5% is 15.00 and 74.90 at 5% is 3.745, stored as 3.75: 18.75 of commission;
    // 14% VAT on it is 2.625, rounded half up to 2.63.
    expect(body).toMatchObject({
      sellerId: nile.id,
      sellerName: 'Nile Vet Supplies',
      month,
      lineCount: 2,
      salesTotal: '374.90',
      commissionTotal: '18.75',
      adjustmentsTotal: '0.00',
      vatPercent: '14.00',
      vatAmount: '2.63',
      totalDue: '21.38',
      dueDate: due,
      status: 'open',
      issuedAt: issueAt.toISOString(),
      version: 1,
    });
    nileStatement = body;
    expect(
      body.lines.map((line) => [line.quantity, line.lineTotal, line.commissionAmount]).sort(),
    ).toEqual([
      [2, '74.90', '3.75'],
      [3, '300.00', '15.00'],
    ]);
    expect((await recordedLines(nile.id)).map((line) => line.statement_id)).toEqual([
      body.id,
      body.id,
    ]);

    const published = await master<OutboxRow>(
      `select ${OUTBOX_COLUMNS} from commission.outbox_events where event_type = 'commission.SettlementIssued' and aggregate_id = $1`,
      [body.id],
    );
    expect(published).toHaveLength(1);
    expect(published[0]).toMatchObject({
      aggregate_type: 'settlement_statement',
      sequence_number: '1',
      payload: {
        statementId: body.id,
        sellerId: nile.id,
        sellerName: 'Nile Vet Supplies',
        month,
        lineCount: 2,
        salesTotal: '374.90',
        commissionTotal: '18.75',
        adjustmentsTotal: '0.00',
        vatPercent: '14.00',
        vatAmount: '2.63',
        totalDue: '21.38',
        dueDate: due,
        status: 'open',
        issuedAt: issueAt.toISOString(),
      },
    });

    // The job run again, by the schedule or by staff, issues nothing twice.
    const again = await run.issue(nile.id, month, new Date(issueAt.getTime() + HOUR));
    expect(again).toMatchObject({ kind: 'already_issued', statement: { id: body.id } });

    const deltaIssued = await run.issue(delta.id, month, issueAt);
    if (deltaIssued.kind !== 'issued') throw new Error(`Delta: ${deltaIssued.kind}`);
    const deltaBody = (
      await request(server())
        .get(`/v1/admin/statements/${deltaIssued.statement.id}`)
        .set(bearer(ops))
    ).body as StatementDetailBody;
    // 120.00 at Delta's 8% is 9.60; VAT 1.344 is 1.34.
    expect(deltaBody).toMatchObject({
      lineCount: 1,
      commissionTotal: '9.60',
      vatAmount: '1.34',
      totalDue: '10.94',
      status: 'open',
    });
    expect(deltaBody.lines[0]?.commissionSource.kind).toBe('agreement');
    deltaStatement = deltaBody;
    expect(
      await master(
        "select count(*)::int as count from commission.outbox_events where event_type = 'commission.SettlementIssued'",
      ),
    ).toEqual([{ count: 2 }]);
  });

  it('never moves a line once it is on a statement, and bills a late line on the next one', async () => {
    const [attached] = await recordedLines(nile.id);
    if (attached === undefined) throw new Error('no Nile line');
    await expect(
      master('update commission.statement_lines set statement_id = null where order_line_id = $1', [
        attached.order_line_id,
      ]),
    ).rejects.toMatchObject({ code: '23514', constraint: 'statement_lines_history_check' });
    await expect(
      master('update commission.statement_lines set statement_id = $2 where order_line_id = $1', [
        attached.order_line_id,
        deltaStatement.id,
      ]),
    ).rejects.toMatchObject({ code: '23514', constraint: 'statement_lines_history_check' });

    // An order that closes once the month's statement is out waits for the next statement.
    const late = (await placeOrders([{ offerId: nileAmoxi.id, quantity: 1 }], [nile.id])).get(
      nile.id,
    );
    if (late === undefined) throw new Error('no late order');
    await deliverAsSeller(nile.id, late.id, nileMember);
    expect(await closeDelivered()).toBe(1);
    expect(await deliverClosings()).toHaveLength(1);
    const after = nextMonth(month);
    const issueAt = dayAfter(after);
    expect(await run.issue(nile.id, month, issueAt)).toMatchObject({ kind: 'already_issued' });

    // Staff gave sellers 15 days to pay: the next statement is due 15 days after it is issued.
    await changeSettings({ settlementDueDays: 15 });
    const next = await run.issue(nile.id, after, issueAt);
    if (next.kind !== 'issued') throw new Error(`late statement: ${next.kind}`);
    const lateBody = (await sellerDetail(nile.id, next.statement.id, nileMember))
      .body as StatementDetailBody;
    expect(lateBody).toMatchObject({
      month: after,
      lineCount: 1,
      salesTotal: '100.00',
      commissionTotal: '5.00',
      vatAmount: '0.70',
      totalDue: '5.70',
      dueDate: `${nextMonth(after)}-16`,
    });
    expect(lateBody.lines.map((line) => line.orderNumber)).toEqual([late.number]);
    // The line closed in the earlier month; the statement says so.
    expect(cairoMonth(new Date(lateBody.lines[0]?.closedAt ?? ''))).toBe(month);
    lateStatement = lateBody;
  });

  it('lets the store’s team read its own statements and staff read every one', async () => {
    const mine = await sellerList(nile.id, nileMember);
    expect(mine.status, JSON.stringify(mine.body)).toBe(200);
    expect((mine.body as StatementPageBody).items.map((item) => [item.id, item.month])).toEqual([
      [lateStatement.id, lateStatement.month],
      [nileStatement.id, month],
    ]);
    expect(
      (
        (await sellerList(nile.id, nileOwner, `?month=${month}`)).body as StatementPageBody
      ).items.map((item) => item.id),
    ).toEqual([nileStatement.id]);
    expect(
      ((await sellerList(nile.id, nileOwner, '?status=settled')).body as StatementPageBody).items,
    ).toEqual([]);
    const paged = (await sellerList(nile.id, nileOwner, '?limit=1')).body as StatementPageBody;
    expect(paged.items.map((item) => item.id)).toEqual([lateStatement.id]);
    expect(
      (
        (await sellerList(nile.id, nileOwner, `?limit=1&cursor=${paged.nextCursor ?? ''}`))
          .body as StatementPageBody
      ).items.map((item) => item.id),
    ).toEqual([nileStatement.id]);

    const detail = await sellerDetail(nile.id, nileStatement.id, nileOwner);
    expect(detail.status).toBe(200);
    const lines = (detail.body as StatementDetailBody).lines;
    expect(lines.map((line) => line.productId).sort()).toEqual([amoxi.id, vitamin.id].sort());
    expect(lines.every((line) => line.commissionPercent === '5.00')).toBe(true);

    // Nobody outside the team, and no statement of another store.
    expect((await sellerList(nile.id, stranger)).status).toBe(404);
    expect((await sellerDetail(nile.id, deltaStatement.id, nileOwner)).status).toBe(404);
    expect((await sellerDetail(delta.id, nileStatement.id, deltaOwner)).status).toBe(404);
    expect(
      ((await sellerList(delta.id, deltaOwner)).body as StatementPageBody).items.map(
        (item) => item.id,
      ),
    ).toEqual([deltaStatement.id]);

    // Staff read them all, by seller, month and status; buyers and sellers cannot.
    const all = await desk('');
    expect(all.status).toBe(200);
    expect((all.body as StatementPageBody).items.map((item) => item.id).sort()).toEqual(
      [nileStatement.id, deltaStatement.id, lateStatement.id].sort(),
    );
    expect(
      ((await desk(`?sellerId=${delta.id}`)).body as StatementPageBody).items.map(
        (item) => item.id,
      ),
    ).toEqual([deltaStatement.id]);
    expect(
      ((await desk(`?month=${month}`)).body as StatementPageBody).items
        .map((item) => item.id)
        .sort(),
    ).toEqual([nileStatement.id, deltaStatement.id].sort());
    expect(((await desk('?status=open')).body as StatementPageBody).items).toHaveLength(3);
    expect((await desk('', clinicOwner)).status).toBe(403);
    expect((await desk('', nileOwner)).status).toBe(403);
    const unknown = await request(server())
      .get(`/v1/admin/statements/${randomUUID()}`)
      .set(bearer(ops));
    expect(unknown.status).toBe(404);
    expect((unknown.body as ProblemBody).code).toBe('common.not_found');
  });

  it('tells the store’s team a statement is out, in each person’s language', async () => {
    const events = await deliver('notifications', ['commission.outbox_events'], NOTIFIED_EVENTS);
    expect(events.map((event) => event.type)).toEqual([
      'commission.SettlementIssued',
      'commission.SettlementIssued',
      'commission.SettlementIssued',
    ]);
    const rows = await master<MessageRow>(
      `select user_id, channel, template_key, status, skip_reason, subject, body, language_code
         from notifications.deliveries where event_id = $1 order by user_id, channel`,
      [events.find((event) => event.aggregateId === nileStatement.id)?.id],
    );
    // The people here have an email address and no phone number.
    for (const row of rows.filter((one) => one.channel === 'sms')) {
      expect(row).toMatchObject({ status: 'skipped', skip_reason: 'no_address' });
    }
    const emails = new Map(
      rows.filter((row) => row.channel === 'email').map((row) => [row.user_id, row]),
    );
    expect([...emails.keys()].sort()).toEqual([nileOwner.user.id, nileMember.user.id].sort());
    const due = `${nextMonth(month)}-11`;
    expect(emails.get(nileMember.user.id)).toMatchObject({
      template_key: 'settlement_issued',
      status: 'queued',
      language_code: 'en',
      subject: `Nile Vet Supplies: statement for ${monthWords(month, 'en')}`,
      body: `Your statement for ${monthWords(month, 'en')} is ready: 2 order lines, commission of ${price('18.75', 'en')} and VAT of ${price('2.63', 'en')}, ${price('21.38', 'en')} in all. Please pay it by ${dayWords(due, 'en')}. Every line is on the statements page of the store.`,
    });
    expect(emails.get(nileOwner.user.id)).toMatchObject({
      language_code: 'ar',
      subject: `كشف حساب Nile Vet Supplies عن شهر ${monthWords(month, 'ar')}`,
      body: `كشف حسابكم عن شهر ${monthWords(month, 'ar')} جاهز: بندان من الطلبات، بعمولة ${price('18.75', 'ar')} وضريبة قيمة مضافة ${price('2.63', 'ar')}، والإجمالي ${price('21.38', 'ar')}. يُرجى السداد في موعد أقصاه ${dayWords(due, 'ar')}. تجدون كل البنود في صفحة كشوف الحساب بمتجركم.`,
    });

    const toDelta = await master<MessageRow>(
      "select user_id, channel, template_key, status, skip_reason, subject, body, language_code from notifications.deliveries where event_id = $1 and channel = 'email'",
      [events.find((event) => event.aggregateId === deltaStatement.id)?.id],
    );
    expect(toDelta.map((row) => [row.user_id, row.language_code])).toEqual([
      [deltaOwner.user.id, 'en'],
    ]);
    expect(toDelta[0]?.body).toContain('1 order line,');
  });
});
