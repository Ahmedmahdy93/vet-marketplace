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
import { OverdueStatements } from '../../src/modules/commission/application/overdue-statements.js';
import { StatementRun } from '../../src/modules/commission/application/statement-run.js';
import { cairoDay, cairoMonth, nextMonth } from '../../src/modules/commission/domain/statement.js';
import { OnClaimClosed } from '../../src/modules/commission/infrastructure/on-claim-closed.js';
import { OnSellerApproved } from '../../src/modules/commission/infrastructure/on-seller-approved.js';
import { BullStatementQueue } from '../../src/modules/commission/infrastructure/statement-jobs.js';
import { NOTIFIED_EVENTS } from '../../src/modules/notifications/domain/triggers.js';
import { OnSellerChanged } from '../../src/modules/offers/infrastructure/on-seller-changed.js';
import { OrderDeadlines } from '../../src/modules/orders/application/order-deadlines.js';
import { deliveryJobId, type DomainEvent, EventConsumers } from '../../src/shared/events/index.js';
import { Queues } from '../../src/shared/jobs/index.js';
import { OBJECT_STORAGE } from '../../src/shared/storage/object-storage.js';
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

interface AdjustmentBody {
  id: string;
  sellerId: string;
  kind: string;
  amount: string;
  reason: string | null;
  claim: {
    claimId: string;
    claimNumber: string;
    orderNumber: string;
    refundAmount: string;
    commissionPercent: string;
  } | null;
  carriedFromStatementId: string | null;
  recordedBy: string | null;
  recordedAt: string;
  statementId: string | null;
}

interface PaymentBody {
  id: string;
  statementId: string;
  kind: string;
  amount: string;
  method: string | null;
  reference: string | null;
  receivedOn: string | null;
  reversesPaymentId: string | null;
  reversedBy: string | null;
  reason: string | null;
  recordedBy: string;
}

interface StatementBody {
  id: string;
  sellerId: string;
  month: string;
  lineCount: number;
  commissionTotal: string;
  adjustmentsTotal: string;
  vatAmount: string;
  totalDue: string;
  dueDate: string;
  status: string;
  version: number;
  paidTotal: string;
  balance: string;
  overdue: boolean;
  overdueAt: string | null;
}

interface StatementDetailBody extends StatementBody {
  adjustments: AdjustmentBody[];
  payments: PaymentBody[];
}

interface PageBody<T> {
  items: T[];
  nextCursor: string | null;
}

interface ClaimDetailBody {
  claim: { id: string; number: string; version: number; status: string };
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
  template_key: string;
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

/** Noon on the 1st of the month after `month`, in Cairo too: the month has ended. */
const dayAfter = (month: string) => new Date(`${nextMonth(month)}-01T10:00:00Z`);

const photoKey = () => `claim-photos/2027/01/${randomUUID()}.jpg`;

describe('settling statements: claim credits, corrections, payments and the overdue suspension', () => {
  let database: TestDatabase;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  const password = 'correct horse battery staple';
  const uploads = new Set<string>();
  let admin: SessionBody;
  let ops: SessionBody;
  let clinicOwner: SessionBody;
  let nileOwner: SessionBody;
  let deltaOwner: SessionBody;
  let stranger: SessionBody;
  let store: Versioned;
  let nile: Versioned;
  let delta: Versioned;
  let amoxi: Versioned;
  let nileAmoxi: Versioned;
  let deltaAmoxi: Versioned;
  let storeAmoxi: Versioned;
  let clinic: { id: string };
  let cairo: { id: string };
  let run: StatementRun;
  let overdue: OverdueStatements;
  let deadlines: OrderDeadlines;
  /** The Cairo month the orders closed in. */
  let month: string;
  let nileOrder: { id: string; number: string };
  let nileClaim: ClaimDetailBody['claim'];
  let correction: AdjustmentBody;
  let nileStatement: StatementDetailBody;
  let deltaStatement: StatementDetailBody;
  let firstPayment: PaymentBody;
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

  /** Hands Commission's standing events to Sellers, as the worker would. */
  const deliverStandings = () =>
    deliver(
      'sellers',
      ['commission.outbox_events'],
      ['commission.SettlementOverdue', 'commission.SettlementPaymentRecorded'],
    );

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

  async function adminSeller(id: string): Promise<Versioned & { status: string }> {
    const current = await request(server()).get(`/v1/admin/sellers/${id}`).set(bearer(admin));
    expect(current.status).toBe(200);
    return current.body as Versioned & { status: string };
  }

  async function openSeller(id: string): Promise<Versioned> {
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

  async function apply(owner: SessionBody, application: object): Promise<string> {
    const applied = await request(server())
      .post('/v1/sellers')
      .set(bearer(owner))
      .send(application);
    expect(applied.status, JSON.stringify(applied.body)).toBe(201);
    return (applied.body as Versioned).id;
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

  async function step(path: string, who: SessionBody, body: object): Promise<void> {
    const response = await request(server()).post(path).set(bearer(who)).send(body);
    expect(response.status, `${path}: ${JSON.stringify(response.body)}`).toBe(200);
  }

  async function lineOf(orderId: string): Promise<string> {
    const lines = await master<{ id: string }>(
      'select id from orders.order_lines where order_id = $1',
      [orderId],
    );
    const line = lines[0];
    if (line === undefined) throw new Error(`order ${orderId} has no line`);
    return line.id;
  }

  /** A claim on packs of the order's line that staff decide at once, closing it. */
  async function decidedClaim(
    orderId: string,
    quantity: number,
    decision: Record<string, unknown>,
  ): Promise<ClaimDetailBody['claim']> {
    const key = photoKey();
    uploads.add(key);
    const opened = await request(server())
      .post(`/v1/organizations/${clinic.id}/orders/${orderId}/claims`)
      .set(bearer(clinicOwner))
      .send({
        orderLineId: await lineOf(orderId),
        kind: 'defective',
        quantity,
        description: 'The bottles arrived cracked and leaking.',
        photos: [key],
      });
    expect(opened.status, JSON.stringify(opened.body)).toBe(201);
    const claim = (opened.body as ClaimDetailBody).claim;
    const decided = await request(server())
      .post(`/v1/admin/claims/${claim.id}/decide`)
      .set(bearer(ops))
      .send({ version: claim.version, note: 'Checked the photos with the store', ...decision });
    expect(decided.status, JSON.stringify(decided.body)).toBe(200);
    return (decided.body as ClaimDetailBody).claim;
  }

  async function adjustmentRows(sellerId: string) {
    return master<{
      kind: string;
      amount: string;
      claim_id: string | null;
      carried_from_statement_id: string | null;
      statement_id: string | null;
    }>(
      `select kind, amount::text, claim_id, carried_from_statement_id, statement_id
         from commission.statement_adjustments where seller_id = $1 order by recorded_at, id`,
      [sellerId],
    );
  }

  const adminDetail = async (statementId: string): Promise<StatementDetailBody> => {
    const response = await request(server())
      .get(`/v1/admin/statements/${statementId}`)
      .set(bearer(ops));
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return response.body as StatementDetailBody;
  };
  const pay = (statementId: string, body: object, key: string = randomUUID(), who = admin) =>
    request(server())
      .post(`/v1/admin/statements/${statementId}/payments`)
      .set(bearer(who))
      .set('Idempotency-Key', key)
      .send(body);
  const reverse = (statementId: string, paymentId: string, body: object, who = admin) =>
    request(server())
      .post(`/v1/admin/statements/${statementId}/payments/${paymentId}/reverse`)
      .set(bearer(who))
      .send(body);
  const correct = (body: object, who = admin, key: string | null = randomUUID()) => {
    const call = request(server()).post('/v1/admin/statement-adjustments').set(bearer(who));
    return (key === null ? call : call.set('Idempotency-Key', key)).send(body);
  };

  const sellerStatus = (sellerId: string) =>
    master<{ status: string }>('select status from sellers.sellers where id = $1', [sellerId]);
  const statusChanges = (sellerId: string) =>
    master<{
      from_status: string;
      to_status: string;
      source: string;
      changed_by: string | null;
      reason: string | null;
    }>(
      'select from_status, to_status, source, changed_by, reason from sellers.status_changes where seller_id = $1 order by created_at, id',
      [sellerId],
    );

  beforeAll(async () => {
    database = await createTestDatabase();
    process.env.AUTH_TOKEN_SECRET = 'a-test-secret-that-is-long-enough-for-hs256';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(OBJECT_STORAGE)
      .useValue({
        head: (key: string) =>
          Promise.resolve(
            uploads.has(key) ? { contentType: 'image/jpeg', sizeBytes: 4096 } : undefined,
          ),
        read: () => Promise.resolve(undefined),
        write: () => Promise.resolve(),
        delete: () => Promise.resolve(),
        signedDownloadUrl: (key: string) =>
          Promise.resolve({
            url: `https://files.test/${key}`,
            expiresAt: new Date('2027-01-01T00:05:00Z'),
          }),
        createUploadPolicy: () => Promise.reject(new Error('not in this test')),
      })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
    run = app.get(StatementRun);
    overdue = app.get(OverdueStatements);
    deadlines = app.get(OrderDeadlines);
    admin = await signUp('admin@settlement-test.eg', { staffRole: 'admin' });
    ops = await signUp('ops@settlement-test.eg', { staffRole: 'ops' });
    clinicOwner = await signUp('clinic@settlement-test.eg');
    nileOwner = await signUp('nile@settlement-test.eg');
    deltaOwner = await signUp('delta@settlement-test.eg', { language: 'en' });
    stranger = await signUp('stranger@settlement-test.eg');

    // No launch promotion: approval opens the default 5% at once. Three days of grace.
    await changeSettings({ promoMonths: 0, settlementGraceDays: 3 });

    expect(
      (await request(server()).post('/v1/admin/catalog/launch-terms').set(bearer(admin))).status,
    ).toBe(200);
    const category = await request(server())
      .post('/v1/admin/catalog/terms/categories')
      .set(bearer(admin))
      .send({ translations: { ar: { name: 'أدوية' }, en: { name: 'Medicines' } } });
    expect(category.status, JSON.stringify(category.body)).toBe(201);
    const created = await request(server())
      .post('/v1/admin/catalog/products')
      .set(bearer(admin))
      .send({
        categoryId: (category.body as Versioned).id,
        packQuantity: 100,
        packUnitCode: 'ml',
        translations: {
          ar: { name: 'أموكسيسيلين', description: 'وصف المنتج.' },
          en: { name: 'Amoxicillin', description: 'Amoxicillin, described.' },
        },
      });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const published = await request(server())
      .post(`/v1/admin/catalog/products/${(created.body as Versioned).id}/publish`)
      .set(bearer(admin))
      .send({ version: (created.body as Versioned).version });
    expect(published.status, JSON.stringify(published.body)).toBe(200);
    amoxi = published.body as Versioned;

    const createdStore = await request(server())
      .post('/v1/admin/sellers')
      .set(bearer(admin))
      .send(storeApplication);
    expect(createdStore.status, JSON.stringify(createdStore.body)).toBe(201);
    store = await openSeller((createdStore.body as Versioned).id);
    nile = await openSeller(await apply(nileOwner, nileApplication));
    delta = await openSeller(await apply(deltaOwner, deltaApplication));

    nileAmoxi = await offer(`/v1/sellers/${nile.id}/offers`, nileOwner, {
      productId: amoxi.id,
      unitPrice: '100',
      onHand: 100,
    });
    deltaAmoxi = await offer(`/v1/sellers/${delta.id}/offers`, deltaOwner, {
      productId: amoxi.id,
      unitPrice: '120',
      onHand: 100,
    });
    storeAmoxi = await offer(`/v1/admin/sellers/${store.id}/offers`, admin, {
      productId: amoxi.id,
      unitPrice: '90',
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

  it('credits the commission on a refund that stands on a closed claim, once', async () => {
    // One order from each store: 3 packs from Nile (300.00, 5% = 15.00), 1 from Delta (120.00,
    // 5% = 6.00) and 1 from the platform's own store.
    for (const [offerId, quantity] of [
      [nileAmoxi.id, 3],
      [deltaAmoxi.id, 1],
      [storeAmoxi.id, 1],
    ] as const) {
      const added = await request(server())
        .post(`/v1/organizations/${clinic.id}/cart/items`)
        .set(bearer(clinicOwner))
        .send({ offerId, quantity });
      expect(added.status, JSON.stringify(added.body)).toBe(200);
    }
    const checkout = await request(server())
      .post(`/v1/organizations/${clinic.id}/checkout`)
      .set(bearer(clinicOwner))
      .set('Idempotency-Key', randomUUID())
      .send({
        addressId: cairo.id,
        payments: [nile.id, delta.id, store.id].map((sellerId) => ({ sellerId, method: 'cod' })),
      });
    expect(checkout.status, JSON.stringify(checkout.body)).toBe(201);
    const orders = new Map(
      (checkout.body as CheckoutBody).orders.map((order) => [order.sellerId, order]),
    );
    const placedNile = orders.get(nile.id);
    const deltaOrder = orders.get(delta.id);
    const ownOrder = orders.get(store.id);
    if (placedNile === undefined || deltaOrder === undefined || ownOrder === undefined) {
      throw new Error('an order is missing');
    }
    nileOrder = placedNile;
    for (const [sellerId, order, who] of [
      [nile.id, nileOrder, nileOwner],
      [delta.id, deltaOrder, deltaOwner],
    ] as const) {
      for (const [action, version] of [
        ['accept', 1],
        ['ship', 2],
        ['deliver', 3],
      ] as const) {
        await step(`/v1/sellers/${sellerId}/orders/${order.id}/${action}`, who, { version });
      }
    }
    for (const [status, version] of [
      ['accepted', 1],
      ['shipped', 2],
      ['delivered', 3],
    ] as const) {
      await step(`/v1/admin/orders/${ownOrder.id}/status`, ops, {
        version,
        status,
        reason: 'Own stock, handled by the order manager',
      });
    }

    // Staff decide three claims: a refund of 180.00 by Nile, a replacement by Delta and a refund
    // by the platform's own store.
    nileClaim = await decidedClaim(nileOrder.id, 2, {
      resolution: 'refund',
      refundAmount: '180',
    });
    await decidedClaim(deltaOrder.id, 1, { resolution: 'replace' });
    await decidedClaim(ownOrder.id, 1, { resolution: 'refund', refundAmount: '90' });
    const closings = await deliver('commission', ['claims.outbox_events'], ['claims.ClaimClosed']);
    expect(closings).toHaveLength(3);

    // Only Nile's refund stands to be credited: 5% of 180.00, the percent the line froze.
    const nileRows = await master<{
      kind: string;
      amount: string;
      claim_id: string;
      claim_number: string;
      order_number: string;
      refund_amount: string;
      commission_percent: string;
      statement_id: string | null;
    }>(
      `select kind, amount::text, claim_id, claim_number, order_number, refund_amount::text,
              commission_percent::text, statement_id
         from commission.statement_adjustments where seller_id = $1`,
      [nile.id],
    );
    expect(nileRows).toEqual([
      {
        kind: 'claim_refund',
        amount: '-9.00000',
        claim_id: nileClaim.id,
        claim_number: nileClaim.number,
        order_number: nileOrder.number,
        refund_amount: '180.00000',
        commission_percent: '5.00',
        statement_id: null,
      },
    ]);
    expect(await adjustmentRows(delta.id)).toEqual([]);
    expect(await adjustmentRows(store.id)).toEqual([]);

    // The closing handed over again credits nothing more.
    const nileClosing = closings.find((event) => event.aggregateId === nileClaim.id);
    if (nileClosing === undefined) throw new Error('no closing of the Nile claim');
    await app.get(OnClaimClosed).handle(nileClosing);
    expect(await adjustmentRows(nile.id)).toHaveLength(1);

    // The store's team sees the credit waiting for its next statement; nobody else does.
    const mine = await request(server())
      .get(`/v1/sellers/${nile.id}/statement-adjustments?waiting=true`)
      .set(bearer(nileOwner));
    expect(mine.status, JSON.stringify(mine.body)).toBe(200);
    expect((mine.body as PageBody<AdjustmentBody>).items).toEqual([
      expect.objectContaining({
        sellerId: nile.id,
        kind: 'claim_refund',
        amount: '-9.00',
        reason: null,
        claim: {
          claimId: nileClaim.id,
          claimNumber: nileClaim.number,
          orderNumber: nileOrder.number,
          refundAmount: '180.00',
          commissionPercent: '5.00',
        },
        statementId: null,
      }),
    ]);
    // Which admin recorded a step is for staff only.
    expect((mine.body as PageBody<AdjustmentBody>).items[0]).not.toHaveProperty('recordedBy');
    expect(
      (
        await request(server())
          .get(`/v1/sellers/${nile.id}/statement-adjustments`)
          .set(bearer(stranger))
      ).status,
    ).toBe(404);
    const staffView = await request(server())
      .get(`/v1/admin/statement-adjustments?sellerId=${nile.id}&kind=claim_refund`)
      .set(bearer(ops));
    expect(staffView.status).toBe(200);
    expect((staffView.body as PageBody<AdjustmentBody>).items).toEqual([
      expect.objectContaining({ kind: 'claim_refund', recordedBy: null }),
    ]);
    expect(
      (await request(server()).get('/v1/admin/statement-adjustments').set(bearer(nileOwner)))
        .status,
    ).toBe(403);
  });

  it('takes corrections from admins only, in whole piastres, never for the own store', async () => {
    const reason = 'Commission on the December delivery fees was missed';
    const key = randomUUID();
    const added = await correct({ sellerId: nile.id, amount: '25', reason }, admin, key);
    expect(added.status, JSON.stringify(added.body)).toBe(201);
    correction = added.body as AdjustmentBody;
    // A second click with the same key records nothing more; a key is required.
    const replayed = await correct({ sellerId: nile.id, amount: '25', reason }, admin, key);
    expect(replayed.status).toBe(201);
    expect(replayed.headers['idempotent-replayed']).toBe('true');
    expect((replayed.body as AdjustmentBody).id).toBe(correction.id);
    const keyless = await correct({ sellerId: nile.id, amount: '25', reason }, admin, null);
    expect(keyless.status).toBe(400);
    expect((keyless.body as ProblemBody).code).toBe('common.idempotency_key_missing');
    expect(
      await master(
        "select id from commission.statement_adjustments where seller_id = $1 and kind = 'correction'",
        [nile.id],
      ),
    ).toHaveLength(1);
    expect(correction).toMatchObject({
      sellerId: nile.id,
      kind: 'correction',
      amount: '25.00',
      reason,
      claim: null,
      recordedBy: admin.user.id,
      statementId: null,
    });
    // Delta is credited 20.00 for a mistake in its favour.
    expect(
      (await correct({ sellerId: delta.id, amount: '-20.00', reason: 'Goodwill credit' })).status,
    ).toBe(201);

    expect((await correct({ sellerId: nile.id, amount: '5', reason }, ops)).status).toBe(403);
    for (const amount of ['0', '0.00', '1.005']) {
      const refused = await correct({ sellerId: nile.id, amount, reason });
      expect(refused.status, amount).toBe(422);
      expect((refused.body as ProblemBody).code).toBe('commission.invalid_amount');
    }
    const own = await correct({ sellerId: store.id, amount: '10', reason });
    expect(own.status).toBe(409);
    expect((own.body as ProblemBody).code).toBe('commission.own_store_not_billed');
    expect((await correct({ sellerId: randomUUID(), amount: '10', reason })).status).toBe(404);
    expect((await correct({ sellerId: nile.id, amount: '10', reason: ' ' })).status).toBe(422);

    // Audited with the amount and the reason.
    const audits = await master<{ payload: Record<string, unknown> }>(
      "select payload from commission.outbox_events where event_type = 'commission.AuditRecorded' and aggregate_id = $1",
      [correction.id],
    );
    expect(audits.map((row) => row.payload)).toEqual([
      {
        action: 'adjustment.recorded',
        entityType: 'commission.statement_adjustment',
        entityId: correction.id,
        changedFields: ['amount'],
        before: null,
        after: { sellerId: nile.id, kind: 'correction', amount: '25.00', reason },
      },
    ]);
  });

  it('puts the waiting adjustments on the next statement and carries a credit it cannot use', async () => {
    // The orders close once the claim window has passed; their lines wait for a statement.
    expect(await deadlines.closeDue(new Date(Date.now() + 7 * DAY + HOUR))).toBe(3);
    await deliver('commission', ['orders.outbox_events'], ['orders.OrderClosed']);
    const closed = await master<{ closed_at: Date }>(
      'select closed_at from commission.statement_lines where seller_id = $1',
      [nile.id],
    );
    month = cairoMonth(closed[0]?.closed_at ?? new Date());

    // Nile has lines and adjustments, Delta a line and a credit: both are queued. The platform's
    // own store has neither.
    const queue = app.get(Queues).get(BullStatementQueue.QUEUE);
    const keys = [nile.id, delta.id].map((sellerId) => `settlement-${sellerId}-${month}`);
    try {
      expect(await run.queueMonth(month, dayAfter(month))).toEqual({ month, sellers: 2 });
    } finally {
      // No worker runs in these tests: the jobs only wait. Leave the queue as it was.
      await queue.drain(true);
      for (const key of keys) await queue.removeDeduplicationKey(key);
    }

    const issueAt = dayAfter(month);
    const issued = await run.issue(nile.id, month, issueAt);
    if (issued.kind !== 'issued') throw new Error(`Nile's statement was ${issued.kind}`);
    nileStatement = await adminDetail(issued.statement.id);
    // 15.00 of commission, -9.00 + 25.00 of adjustments: 31.00, and 14% VAT on it, 4.34.
    expect(nileStatement).toMatchObject({
      lineCount: 1,
      commissionTotal: '15.00',
      adjustmentsTotal: '16.00',
      vatAmount: '4.34',
      totalDue: '35.34',
      dueDate: `${nextMonth(month)}-11`,
      status: 'open',
      version: 1,
      paidTotal: '0.00',
      balance: '35.34',
      overdue: false,
      overdueAt: null,
      payments: [],
    });
    expect(nileStatement.adjustments.map((item) => [item.kind, item.amount])).toEqual([
      ['claim_refund', '-9.00'],
      ['correction', '25.00'],
    ]);
    expect(
      nileStatement.adjustments.every((item) => item.statementId === issued.statement.id),
    ).toBe(true);

    const deltaIssued = await run.issue(delta.id, month, issueAt);
    if (deltaIssued.kind !== 'issued') throw new Error(`Delta's statement was ${deltaIssued.kind}`);
    deltaStatement = await adminDetail(deltaIssued.statement.id);
    // 6.00 of commission and a 20.00 credit: the statement ends at zero and carries 14.00.
    expect(deltaStatement).toMatchObject({
      commissionTotal: '6.00',
      adjustmentsTotal: '-6.00',
      vatAmount: '0.00',
      totalDue: '0.00',
      status: 'settled',
      balance: '0.00',
    });
    expect(deltaStatement.adjustments.map((item) => [item.kind, item.amount])).toEqual([
      ['correction', '-20.00'],
      ['carried_credit', '14.00'],
    ]);
    expect(await adjustmentRows(delta.id)).toEqual([
      expect.objectContaining({ kind: 'correction', statement_id: deltaStatement.id }),
      expect.objectContaining({
        kind: 'carried_credit',
        amount: '14.00000',
        statement_id: deltaStatement.id,
      }),
      {
        kind: 'carried_credit',
        amount: '-14.00000',
        claim_id: null,
        carried_from_statement_id: deltaStatement.id,
        statement_id: null,
      },
    ]);

    const published = await master<{ payload: Record<string, unknown> }>(
      "select payload from commission.outbox_events where event_type = 'commission.SettlementIssued' and aggregate_id = $1",
      [deltaStatement.id],
    );
    expect(published[0]?.payload).toMatchObject({
      adjustmentsTotal: '-6.00',
      totalDue: '0.00',
      adjustments: [
        { kind: 'correction', amount: '-20.00', claimId: null },
        { kind: 'carried_credit', amount: '14.00', claimId: null },
      ],
    });

    // Credit carried in alone waits for Delta's next sale or correction.
    const later = nextMonth(month);
    expect(await run.issue(delta.id, later, dayAfter(later))).toEqual({ kind: 'nothing_to_bill' });
    expect(
      (
        await request(server())
          .get(`/v1/sellers/${delta.id}/statement-adjustments?waiting=true`)
          .set(bearer(deltaOwner))
      ).body as PageBody<AdjustmentBody>,
    ).toMatchObject({
      items: [
        { kind: 'carried_credit', amount: '-14.00', carriedFromStatementId: deltaStatement.id },
      ],
    });
  });

  it('records payments and reversals against a statement, each once', async () => {
    const today = cairoDay(new Date());
    const key = randomUUID();
    const body = {
      version: 1,
      amount: '20',
      method: 'instapay',
      reference: 'IP-778',
      receivedOn: today,
    };
    const paid = await pay(nileStatement.id, body, key);
    expect(paid.status, JSON.stringify(paid.body)).toBe(201);
    const afterPayment = paid.body as StatementDetailBody;
    expect(afterPayment).toMatchObject({
      paidTotal: '20.00',
      balance: '15.34',
      status: 'open',
      version: 2,
    });
    const [recorded] = afterPayment.payments;
    if (!recorded) throw new Error('the payment is missing from the statement');
    firstPayment = recorded;
    expect(afterPayment.payments).toEqual([
      expect.objectContaining({
        kind: 'payment',
        amount: '20.00',
        method: 'instapay',
        reference: 'IP-778',
        receivedOn: today,
        reversesPaymentId: null,
        reversedBy: null,
        recordedBy: admin.user.id,
      }),
    ]);

    // The same key and request answer the same again, recording nothing new.
    const replayed = await pay(nileStatement.id, body, key);
    expect(replayed.status).toBe(201);
    expect(replayed.headers['idempotent-replayed']).toBe('true');
    expect((replayed.body as StatementDetailBody).payments).toHaveLength(1);
    expect((await pay(nileStatement.id, { ...body, amount: '1' }, key)).status).toBe(422);

    const tooLarge = await pay(nileStatement.id, { ...body, version: 2, amount: '15.35' });
    expect(tooLarge.status).toBe(422);
    expect(tooLarge.body as ProblemBody).toMatchObject({
      code: 'commission.payment_too_large',
      params: { balance: '15.34' },
    });
    const stale = await pay(nileStatement.id, { ...body, amount: '1' });
    expect(stale.status).toBe(409);
    expect((stale.body as ProblemBody).code).toBe('common.version_conflict');
    const tomorrow = cairoDay(new Date(Date.now() + DAY));
    const future = await pay(nileStatement.id, { ...body, version: 2, receivedOn: tomorrow });
    expect(future.status).toBe(422);
    expect((future.body as ProblemBody).code).toBe('commission.invalid_received_on');
    const piastre = await pay(nileStatement.id, { ...body, version: 2, amount: '0.005' });
    expect((piastre.body as ProblemBody).code).toBe('commission.invalid_amount');
    expect((await pay(nileStatement.id, { ...body, version: 2 }, randomUUID(), ops)).status).toBe(
      403,
    );
    expect((await pay(nileStatement.id, { ...body, version: 2, method: 'card' })).status).toBe(422);

    // The rest settles it; nothing more is taken.
    const rest = await pay(nileStatement.id, {
      version: 2,
      amount: '15.34',
      method: 'bank_transfer',
      receivedOn: today,
    });
    expect(rest.status, JSON.stringify(rest.body)).toBe(201);
    expect(rest.body as StatementDetailBody).toMatchObject({
      paidTotal: '35.34',
      balance: '0.00',
      status: 'settled',
      version: 3,
    });
    const settled = await pay(nileStatement.id, { ...body, version: 3, amount: '1' });
    expect(settled.status).toBe(409);
    expect((settled.body as ProblemBody).code).toBe('commission.statement_settled');

    // The first payment was typed against the wrong store: reversed, the statement owes it again.
    const reversed = await reverse(nileStatement.id, firstPayment.id, {
      version: 3,
      reason: 'Recorded against the wrong store',
    });
    expect(reversed.status, JSON.stringify(reversed.body)).toBe(200);
    const afterReversal = reversed.body as StatementDetailBody;
    expect(afterReversal).toMatchObject({
      paidTotal: '15.34',
      balance: '20.00',
      status: 'open',
      version: 4,
    });
    const reversal = afterReversal.payments.find((payment) => payment.kind === 'reversal');
    expect(reversal).toMatchObject({
      amount: '-20.00',
      method: null,
      receivedOn: null,
      reversesPaymentId: firstPayment.id,
      reason: 'Recorded against the wrong store',
    });
    expect(afterReversal.payments.find((payment) => payment.id === firstPayment.id)).toMatchObject({
      reversedBy: reversal?.id,
    });
    const again = await reverse(nileStatement.id, firstPayment.id, { version: 4, reason: 'Twice' });
    expect(again.status).toBe(409);
    expect((again.body as ProblemBody).code).toBe('commission.payment_already_reversed');
    const ofReversal = await reverse(nileStatement.id, reversal?.id ?? '', {
      version: 4,
      reason: 'No',
    });
    expect((ofReversal.body as ProblemBody).code).toBe('commission.payment_not_reversible');
    expect(
      (await reverse(deltaStatement.id, firstPayment.id, { version: 1, reason: 'Other' })).status,
    ).toBe(404);
    expect(
      (await reverse(nileStatement.id, firstPayment.id, { version: 4, reason: 'R' }, ops)).status,
    ).toBe(403);

    // Each step published the payment with the store's standing, and was audited.
    const events = await master<{ sequence_number: string; payload: Record<string, unknown> }>(
      "select sequence_number, payload from commission.outbox_events where event_type = 'commission.SettlementPaymentRecorded' and aggregate_id = $1 order by sequence_number",
      [nileStatement.id],
    );
    expect(
      events.map((row) => [row.sequence_number, row.payload.kind, row.payload.amount]),
    ).toEqual([
      ['2', 'payment', '20.00'],
      ['3', 'payment', '15.34'],
      ['4', 'reversal', '-20.00'],
    ]);
    expect(events[2]?.payload).toMatchObject({
      statementId: nileStatement.id,
      sellerId: nile.id,
      sellerName: 'Nile Vet Supplies',
      month,
      balance: '20.00',
      status: 'open',
      overdue: false,
      overdueCount: 0,
      standingVersion: 1,
      reversesPaymentId: firstPayment.id,
    });
    const audits = await master<{ payload: { action: string; after: Record<string, unknown> } }>(
      "select payload from commission.outbox_events where event_type = 'commission.AuditRecorded' and aggregate_id = $1 order by sequence_number",
      [nileStatement.id],
    );
    expect(audits.map((row) => row.payload.action)).toEqual([
      'settlement.payment_recorded',
      'settlement.payment_recorded',
      'settlement.payment_reversed',
    ]);

    // The store's team reads what it paid, without which admin recorded it.
    const read = await request(server())
      .get(`/v1/sellers/${nile.id}/statements/${nileStatement.id}`)
      .set(bearer(nileOwner));
    expect(read.status).toBe(200);
    const readBody = read.body as StatementDetailBody;
    expect(readBody.payments).toHaveLength(3);
    for (const payment of readBody.payments) expect(payment).not.toHaveProperty('recordedBy');
    for (const adjustment of readBody.adjustments) {
      expect(adjustment).not.toHaveProperty('recordedBy');
    }
  });

  it('suspends a store with an overdue statement and reinstates it once paid', async () => {
    const due = `${nextMonth(month)}-11`;
    // Due on the 11th with three days of grace: overdue from the 15th.
    expect(await overdue.flag(new Date(`${nextMonth(month)}-14T10:00:00Z`))).toBe(0);
    const foundAt = new Date(`${nextMonth(month)}-15T01:30:00Z`);
    expect(await overdue.flag(foundAt)).toBe(1);
    expect(await overdue.flag(foundAt)).toBe(0);

    const found = await adminDetail(nileStatement.id);
    expect(found).toMatchObject({
      status: 'open',
      balance: '20.00',
      overdue: true,
      overdueAt: foundAt.toISOString(),
      version: 5,
      dueDate: due,
    });
    // Delta's statement owes nothing: never overdue.
    expect((await adminDetail(deltaStatement.id)).overdue).toBe(false);
    const listed = await request(server())
      .get('/v1/admin/statements?overdue=true')
      .set(bearer(ops));
    expect((listed.body as PageBody<StatementBody>).items.map((item) => item.id)).toEqual([
      nileStatement.id,
    ]);
    expect(
      (
        (
          await request(server())
            .get(`/v1/sellers/${nile.id}/statements?overdue=false`)
            .set(bearer(nileOwner))
        ).body as PageBody<StatementBody>
      ).items,
    ).toEqual([]);
    const flagged = await master<{ sequence_number: string; payload: Record<string, unknown> }>(
      "select sequence_number, payload from commission.outbox_events where event_type = 'commission.SettlementOverdue' and aggregate_id = $1",
      [nileStatement.id],
    );
    expect(flagged).toEqual([
      {
        sequence_number: '5',
        payload: expect.objectContaining({
          sellerId: nile.id,
          month,
          balance: '20.00',
          overdue: true,
          overdueCount: 1,
          standingVersion: 2,
          overdueAt: foundAt.toISOString(),
        }) as unknown,
      },
    ]);

    // Sellers suspends the store from the standing, as the settlement.
    await deliverStandings();
    expect(await sellerStatus(nile.id)).toEqual([{ status: 'suspended' }]);
    expect((await statusChanges(nile.id)).at(-1)).toEqual({
      from_status: 'active',
      to_status: 'suspended',
      source: 'settlement',
      changed_by: null,
      reason: `لم يُسدَّد كشف حساب ${month} بعد موعد استحقاقه / The ${month} statement is unpaid past its due date`,
    });
    const suspended = await master<{ payload: Record<string, unknown> }>(
      "select payload from sellers.outbox_events where aggregate_id = $1 and event_type = 'sellers.SellerSuspended'",
      [nile.id],
    );
    expect(suspended[0]?.payload).toMatchObject({ source: 'settlement', status: 'suspended' });
    // The same standing handed over again moves nothing.
    expect(await deliverStandings()).toEqual([]);

    // Paid in full: the standing has no overdue statement, and the store comes back.
    const paid = await pay(nileStatement.id, {
      version: 5,
      amount: '20.00',
      method: 'cash',
      reference: null,
      receivedOn: cairoDay(new Date()),
    });
    expect(paid.status, JSON.stringify(paid.body)).toBe(201);
    expect(paid.body as StatementDetailBody).toMatchObject({
      status: 'settled',
      overdue: false,
      overdueAt: foundAt.toISOString(),
    });
    const standings = await deliverStandings();
    expect(standings.map((event) => event.payload.overdueCount)).toEqual([0]);
    expect(await sellerStatus(nile.id)).toEqual([{ status: 'active' }]);
    expect((await statusChanges(nile.id)).at(-1)).toMatchObject({
      from_status: 'suspended',
      to_status: 'active',
      source: 'settlement',
      changed_by: null,
    });
  });

  it('leaves a staff decision standing until the standing changes again', async () => {
    // A correction recorded after the month's statement goes on the next one.
    expect(
      (await correct({ sellerId: nile.id, amount: '30', reason: 'Late correction' })).status,
    ).toBe(201);
    const later = nextMonth(month);
    const issued = await run.issue(nile.id, later, dayAfter(later));
    if (issued.kind !== 'issued') throw new Error(`the later statement was ${issued.kind}`);
    const second = issued.statement;
    // 30.00 and 14% VAT, 4.20.
    expect(second.totalDue.toJSON()).toBe('34.20');
    expect(second.lineCount).toBe(0);

    expect(await overdue.flag(new Date(`${nextMonth(later)}-15T01:30:00Z`))).toBe(1);
    await deliverStandings();
    expect(await sellerStatus(nile.id)).toEqual([{ status: 'suspended' }]);

    // Staff let the store sell again while it arranges the payment.
    const reinstated = await request(server())
      .post(`/v1/admin/sellers/${nile.id}/reinstate`)
      .set(bearer(admin))
      .send({ version: (await adminSeller(nile.id)).version });
    expect(reinstated.status, JSON.stringify(reinstated.body)).toBe(200);
    expect((await statusChanges(nile.id)).at(-1)).toMatchObject({
      to_status: 'active',
      source: 'staff',
      changed_by: admin.user.id,
    });

    // A part payment leaves one statement overdue: no change to the standing, none to the store.
    const today = cairoDay(new Date());
    const part = await pay(second.id, {
      version: 2,
      amount: '10',
      method: 'instapay',
      receivedOn: today,
    });
    expect(part.status, JSON.stringify(part.body)).toBe(201);
    await deliverStandings();
    expect(await sellerStatus(nile.id)).toEqual([{ status: 'active' }]);
    // Paying the rest brings the count to zero; the store is active already and stays so.
    expect(
      (
        await pay(second.id, {
          version: 3,
          amount: '24.20',
          method: 'instapay',
          receivedOn: today,
        })
      ).status,
    ).toBe(201);
    await deliverStandings();
    expect(await sellerStatus(nile.id)).toEqual([{ status: 'active' }]);
    expect((await statusChanges(nile.id)).at(-1)).toMatchObject({ source: 'staff' });
  });

  it('tells the store’s team of an overdue statement, a payment and a reversal', async () => {
    const events = await deliver('notifications', ['commission.outbox_events'], NOTIFIED_EVENTS);
    const messages = async (type: string, index = 0) => {
      const event = events.filter((one) => one.type === type)[index];
      return master<MessageRow>(
        "select user_id, template_key, subject, body, language_code from notifications.deliveries where event_id = $1 and channel = 'email' order by user_id",
        [event?.id],
      );
    };
    const [overdueMessage] = await messages('commission.SettlementOverdue');
    expect(overdueMessage).toMatchObject({
      user_id: nileOwner.user.id,
      template_key: 'settlement_overdue',
      language_code: 'ar',
      subject: `تأخر سداد كشف حساب Nile Vet Supplies عن شهر ${monthWords(month, 'ar')}`,
    });
    expect(overdueMessage?.body).toContain(`والمتبقي ${price('20.00', 'ar')}`);

    const [firstPaid] = await messages('commission.SettlementPaymentRecorded');
    expect(firstPaid).toMatchObject({
      template_key: 'settlement_payment_recorded',
      body: `سجلنا دفعة بمبلغ ${price('20.00', 'ar')} على كشف حسابكم عن شهر ${monthWords(month, 'ar')}. المتبقي ${price('15.34', 'ar')}.`,
    });
    const [reversedMessage] = await messages('commission.SettlementPaymentRecorded', 2);
    expect(reversedMessage).toMatchObject({
      template_key: 'settlement_payment_reversed',
      body: `ألغينا دفعة بمبلغ ${price('20.00', 'ar')} سُجلت على كشف حسابكم عن شهر ${monthWords(month, 'ar')}، والسبب: Recorded against the wrong store. المتبقي الآن ${price('20.00', 'ar')}.`,
    });

    // The statement message names the adjustments, so its amounts add up.
    const issued = events.filter((event) => event.type === 'commission.SettlementIssued');
    const toNile = await master<MessageRow>(
      "select user_id, template_key, subject, body, language_code from notifications.deliveries where event_id = $1 and channel = 'email'",
      [issued.find((event) => event.aggregateId === nileStatement.id)?.id],
    );
    expect(toNile[0]?.body).toContain(
      `بعمولة ${price('15.00', 'ar')} وتسويات ${price('16.00', 'ar')} وضريبة قيمة مضافة ${price('4.34', 'ar')}، والإجمالي ${price('35.34', 'ar')}.`,
    );
    const toDelta = await master<MessageRow>(
      "select user_id, template_key, subject, body, language_code from notifications.deliveries where event_id = $1 and channel = 'email'",
      [issued.find((event) => event.aggregateId === deltaStatement.id)?.id],
    );
    expect(toDelta[0]?.body).toContain('1 order line and nothing to pay this month.');
  });
});
