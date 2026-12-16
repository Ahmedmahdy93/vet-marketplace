import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/create-app.js';
import { OnSellerApproved } from '../../src/modules/commission/infrastructure/on-seller-approved.js';
import {
  ORDER_STOCK_EVENTS,
  OnOrderChanged,
} from '../../src/modules/offers/infrastructure/on-order-changed.js';
import { OnSellerChanged } from '../../src/modules/offers/infrastructure/on-seller-changed.js';
import { OrderDeadlines } from '../../src/modules/orders/application/order-deadlines.js';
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
  errors?: { code: string; pointer?: string }[];
}

interface OverdueBody {
  kind: string;
  dueAt: string;
  raisedAt: string;
}

interface SummaryBody {
  id: string;
  number: string;
  status: string;
  sellerId: string;
  version: number;
  overdue?: OverdueBody | null;
  totals: { totalDue: string; commissionTotal?: string };
}

interface OrderBody extends SummaryBody {
  statusChanges: {
    fromStatus: string | null;
    toStatus: string;
    actorKind: string;
    changedBy?: string | null;
    reason: string | null;
  }[];
  shipment: { courierName: string | null; trackingNumber: string | null; shippedAt: string } | null;
  awaitingPayment: boolean;
  nextStatuses: string[];
  lines: { commissionPercent?: string }[];
}

interface PageBody {
  items: SummaryBody[];
  nextCursor: string | null;
}

interface CheckoutBody {
  id: string;
  number: string | number;
  orders: { id: string; number: string; sellerId: string }[];
}

interface OutboxRow {
  id: string;
  event_type: string;
  schema_version: number;
  aggregate_type: string;
  aggregate_id: string;
  sequence_number: string;
  payload: Record<string, unknown>;
  actor: { userId: string } | null;
  occurred_at: Date;
}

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

describe('order lifecycle: the seller’s steps, cancellations, stock moves, late flags and the orders desk', () => {
  let database: TestDatabase;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  const password = 'correct horse battery staple';
  let admin: SessionBody;
  let ops: SessionBody;
  let clinicOwner: SessionBody;
  let nileOwner: SessionBody;
  let stranger: SessionBody;
  let store: Versioned;
  let nile: Versioned;
  let nileAmoxi: Versioned;
  let storeVitamin: Versioned;
  let clinic: { id: string };
  let cairo: { id: string };
  let deadlines: OrderDeadlines;
  const delivered = new Set<string>();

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

  function envelope(row: OutboxRow) {
    return {
      id: row.id,
      type: row.event_type,
      schemaVersion: row.schema_version,
      aggregateType: row.aggregate_type,
      aggregateId: row.aggregate_id,
      sequenceNumber: Number(row.sequence_number),
      payload: row.payload,
      actor: null,
      requestContext: null,
      occurredAt: row.occurred_at.toISOString(),
    };
  }

  const OUTBOX_COLUMNS =
    'id, event_type, schema_version, aggregate_type, aggregate_id, sequence_number, payload, actor, occurred_at';

  /** Hands the seller's events to Commission (terms) and Offers (its copy of the seller), as the worker would. */
  async function deliverSellerEvents(sellerId: string): Promise<void> {
    const rows = await master<OutboxRow>(
      `select ${OUTBOX_COLUMNS} from sellers.outbox_events where aggregate_id = $1 and event_type like 'sellers.Seller%' order by sequence_number`,
      [sellerId],
    );
    for (const row of rows) {
      await app.get(OnSellerChanged).handle(envelope(row));
      if (row.event_type === 'sellers.SellerApproved') {
        await app.get(OnSellerApproved).handle(envelope(row));
      }
    }
  }

  async function orderEvents(orderId: string): Promise<OutboxRow[]> {
    return master<OutboxRow>(
      `select ${OUTBOX_COLUMNS} from orders.outbox_events where aggregate_id = $1 order by sequence_number, event_type`,
      [orderId],
    );
  }

  /** Hands the order's stock events Offers has not seen yet to its consumer, in `order` or as listed. */
  async function deliverOrderEvents(orderId: string, reverse = false): Promise<void> {
    const rows = (await orderEvents(orderId)).filter(
      (row) =>
        (ORDER_STOCK_EVENTS as readonly string[]).includes(row.event_type) &&
        !delivered.has(row.id),
    );
    for (const row of reverse ? rows.reverse() : rows) {
      await app.get(OnOrderChanged).handle(envelope(row));
      delivered.add(row.id);
    }
  }

  /** Hands one of the order's events to Offers again, as a redelivery would. */
  async function redeliver(orderId: string, type: string): Promise<void> {
    const row = (await orderEvents(orderId)).find((candidate) => candidate.event_type === type);
    if (row === undefined) throw new Error(`order ${orderId} has no ${type}`);
    await app.get(OnOrderChanged).handle(envelope(row));
  }

  async function stock(offerId: string): Promise<{ onHand: number; reserved: number }> {
    const rows = await master<{ on_hand: number; reserved: number }>(
      'select on_hand, reserved from offers.stock_levels where offer_id = $1',
      [offerId],
    );
    const row = rows[0];
    if (row === undefined) throw new Error(`offer ${offerId} has no stock row`);
    return { onHand: row.on_hand, reserved: row.reserved };
  }

  async function reservations(orderId: string): Promise<string[]> {
    const rows = await master<{ status: string }>(
      'select status from offers.stock_reservations where order_id = $1 order by offer_id',
      [orderId],
    );
    return rows.map((row) => row.status);
  }

  async function adminSeller(id: string): Promise<Versioned> {
    const current = await request(server()).get(`/v1/admin/sellers/${id}`).set(bearer(admin));
    expect(current.status).toBe(200);
    return current.body as Versioned;
  }

  async function approve(id: string): Promise<Versioned> {
    const current = await adminSeller(id);
    const response = await request(server())
      .post(`/v1/admin/sellers/${id}/approve`)
      .set(bearer(admin))
      .send({ version: current.version });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return response.body as Versioned;
  }

  async function zones(id: string, list: { regionCode: string; mode: string; fee: string }[]) {
    const current = await adminSeller(id);
    const response = await request(server())
      .put(`/v1/admin/sellers/${id}/delivery-zones`)
      .set(bearer(admin))
      .send({ zones: list, version: current.version });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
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

  async function offer(
    path: string,
    who: SessionBody,
    body: Record<string, unknown>,
  ): Promise<Versioned> {
    const response = await request(server()).post(path).set(bearer(who)).send(body);
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return response.body as Versioned;
  }

  /** Fills the clinic's cart and checks it out; answers the order of each seller. */
  async function placeOrders(
    lines: { offerId: string; quantity: number }[],
    payments: { sellerId: string; method: string }[],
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
      .send({ addressId: cairo.id, payments });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    const body = response.body as CheckoutBody;
    return new Map(body.orders.map((order) => [order.sellerId, order]));
  }

  async function placeNile(quantity: number): Promise<{ id: string; number: string }> {
    const orders = await placeOrders(
      [{ offerId: nileAmoxi.id, quantity }],
      [{ sellerId: nile.id, method: 'cod' }],
    );
    const order = orders.get(nile.id);
    if (order === undefined) throw new Error('no Nile order');
    return order;
  }

  const sellerOrder = (orderId: string, who = nileOwner, sellerId = nile.id) =>
    request(server()).get(`/v1/sellers/${sellerId}/orders/${orderId}`).set(bearer(who));
  const buyerOrder = (orderId: string) =>
    request(server())
      .get(`/v1/organizations/${clinic.id}/orders/${orderId}`)
      .set(bearer(clinicOwner));
  const sellerStep = (
    orderId: string,
    step: string,
    body: Record<string, unknown>,
    who = nileOwner,
    sellerId = nile.id,
  ) =>
    request(server())
      .post(`/v1/sellers/${sellerId}/orders/${orderId}/${step}`)
      .set(bearer(who))
      .send(body);
  const buyerCancel = (orderId: string, body: Record<string, unknown>) =>
    request(server())
      .post(`/v1/organizations/${clinic.id}/orders/${orderId}/cancel`)
      .set(bearer(clinicOwner))
      .send(body);
  const staffStep = (orderId: string, body: Record<string, unknown>, who = ops) =>
    request(server()).post(`/v1/admin/orders/${orderId}/status`).set(bearer(who)).send(body);
  const desk = async (query: string, who = ops): Promise<PageBody> => {
    const response = await request(server()).get(`/v1/admin/orders${query}`).set(bearer(who));
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return response.body as PageBody;
  };

  async function versionOf(orderId: string): Promise<number> {
    const response = await sellerOrder(orderId);
    expect(response.status).toBe(200);
    return (response.body as OrderBody).version;
  }

  /** Moves a Nile order along as the seller, checking each step answers 200. */
  async function walk(orderId: string, steps: [string, Record<string, unknown>][]): Promise<void> {
    for (const [step, body] of steps) {
      const response = await sellerStep(orderId, step, {
        version: await versionOf(orderId),
        ...body,
      });
      expect(response.status, `${step}: ${JSON.stringify(response.body)}`).toBe(200);
    }
  }

  async function setAcceptHours(hours: number): Promise<void> {
    const current = await request(server()).get('/v1/admin/settings').set(bearer(admin));
    expect(current.status).toBe(200);
    const response = await request(server())
      .put('/v1/admin/settings')
      .set(bearer(admin))
      .send({ version: (current.body as { version: number }).version, orderAcceptHours: hours });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    expect((response.body as { orderAcceptHours: number }).orderAcceptHours).toBe(hours);
  }

  beforeAll(async () => {
    database = await createTestDatabase();
    process.env.AUTH_TOKEN_SECRET = 'a-test-secret-that-is-long-enough-for-hs256';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
    deadlines = app.get(OrderDeadlines);
    admin = await signUp('admin@lifecycle-test.eg', 'admin');
    ops = await signUp('ops@lifecycle-test.eg', 'ops');
    clinicOwner = await signUp('clinic@lifecycle-test.eg');
    nileOwner = await signUp('nile@lifecycle-test.eg');
    stranger = await signUp('stranger@lifecycle-test.eg');

    expect(
      (await request(server()).post('/v1/admin/catalog/launch-terms').set(bearer(admin))).status,
    ).toBe(200);
    const created = await request(server())
      .post('/v1/admin/catalog/terms/categories')
      .set(bearer(admin))
      .send({ translations: { ar: { name: 'أدوية' }, en: { name: 'Medicines' } } });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const medicines = created.body as { id: string };
    const amoxi = await publishedProduct(medicines.id, 'Amoxicillin');
    const vitamin = await publishedProduct(medicines.id, 'Vitamin E');

    const createdStore = await request(server())
      .post('/v1/admin/sellers')
      .set(bearer(admin))
      .send(storeApplication);
    expect(createdStore.status, JSON.stringify(createdStore.body)).toBe(201);
    const storeId = (createdStore.body as Versioned).id;
    await zones(storeId, [{ regionCode: 'EG-C', mode: 'courier', fee: '25' }]);
    store = await approve(storeId);
    await deliverSellerEvents(store.id);
    const instapay = await request(server())
      .put(`/v1/admin/sellers/${store.id}/payment-methods/instapay`)
      .set(bearer(admin))
      .send({ address: 'grepti.store@instapay', version: 0 });
    expect(instapay.status, JSON.stringify(instapay.body)).toBe(200);

    const applied = await request(server())
      .post('/v1/sellers')
      .set(bearer(nileOwner))
      .send(nileApplication);
    expect(applied.status, JSON.stringify(applied.body)).toBe(201);
    const nileId = (applied.body as Versioned).id;
    await zones(nileId, [{ regionCode: 'EG-C', mode: 'self', fee: '0' }]);
    nile = await approve(nileId);
    await deliverSellerEvents(nile.id);

    nileAmoxi = await offer(`/v1/sellers/${nile.id}/offers`, nileOwner, {
      productId: amoxi.id,
      unitPrice: '100',
      leadTimeDays: 3,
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

  it('lets the seller accept, ship and deliver, moves the held stock, and closes the order after the claim window', async () => {
    const order = await placeNile(4);
    expect(await stock(nileAmoxi.id)).toEqual({ onHand: 100, reserved: 4 });

    const fresh = (await sellerOrder(order.id)).body as OrderBody;
    expect(fresh).toMatchObject({
      status: 'placed',
      version: 1,
      shipment: null,
      overdue: null,
      nextStatuses: ['accepted', 'rejected'],
    });
    const buyerView = (await buyerOrder(order.id)).body as OrderBody;
    expect(buyerView.nextStatuses).toEqual(['cancelled']);
    expect(buyerView).not.toHaveProperty('overdue');

    const stale = await sellerStep(order.id, 'accept', { version: 2 });
    expect(stale.status).toBe(409);
    expect((stale.body as ProblemBody).code).toBe('common.version_conflict');
    const early = await sellerStep(order.id, 'deliver', { version: 1 });
    expect(early.status).toBe(409);
    expect(early.body as ProblemBody).toMatchObject({
      code: 'orders.invalid_status_transition',
      params: { status: 'placed', to: 'delivered' },
    });
    expect((await sellerStep(order.id, 'accept', { version: 1 }, stranger)).status).toBe(404);

    const accepted = await sellerStep(order.id, 'accept', { version: 1 });
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200);
    expect(accepted.body as OrderBody).toMatchObject({
      status: 'accepted',
      version: 2,
      nextStatuses: ['shipped', 'cancelled'],
    });

    const shipped = await sellerStep(order.id, 'ship', {
      version: 2,
      courierName: ' Bosta ',
      trackingNumber: 'BST-123456',
    });
    expect(shipped.status, JSON.stringify(shipped.body)).toBe(200);
    expect((shipped.body as OrderBody).shipment).toMatchObject({
      courierName: 'Bosta',
      trackingNumber: 'BST-123456',
    });
    expect(((await buyerOrder(order.id)).body as OrderBody).shipment?.trackingNumber).toBe(
      'BST-123456',
    );
    expect((await sellerStep(order.id, 'ship', { version: 3 })).status).toBe(409);

    // Offers commits the held packs when it hears the order shipped: they leave the shelf.
    await deliverOrderEvents(order.id);
    expect(await stock(nileAmoxi.id)).toEqual({ onHand: 96, reserved: 0 });
    expect(await reservations(order.id)).toEqual(['committed']);
    // A redelivered event moves nothing.
    await redeliver(order.id, 'orders.OrderShipped');
    expect(await stock(nileAmoxi.id)).toEqual({ onHand: 96, reserved: 0 });

    const done = await sellerStep(order.id, 'deliver', { version: 3 });
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    expect(done.body as OrderBody).toMatchObject({ status: 'delivered', nextStatuses: [] });

    const events = await orderEvents(order.id);
    expect(
      events.map((row) => [row.event_type, Number(row.sequence_number), row.aggregate_type]),
    ).toEqual([
      ['orders.OrderPlaced', 1, 'order'],
      ['orders.AuditRecorded', 2, 'audit'],
      ['orders.OrderAccepted', 2, 'order'],
      ['orders.AuditRecorded', 3, 'audit'],
      ['orders.OrderShipped', 3, 'order'],
      ['orders.AuditRecorded', 4, 'audit'],
      ['orders.OrderDelivered', 4, 'order'],
    ]);
    const shippedEvent = events.find((row) => row.event_type === 'orders.OrderShipped');
    expect(shippedEvent?.payload).toMatchObject({
      orderId: order.id,
      number: order.number,
      fromStatus: 'accepted',
      status: 'shipped',
      actorKind: 'seller',
      courierName: 'Bosta',
      trackingNumber: 'BST-123456',
      totalDue: '400.00',
    });
    expect(JSON.stringify(shippedEvent?.payload)).not.toMatch(/فؤاد|منى|\+20/);
    expect(shippedEvent?.actor).toEqual({ userId: nileOwner.user.id });
    expect(
      events
        .filter((row) => row.event_type === 'orders.AuditRecorded')
        .map((row) => row.payload.action),
    ).toEqual(['order.accepted', 'order.shipped', 'order.delivered']);

    // The claim window is 7 days: nothing closes before it ends, then the job closes it once.
    const now = Date.now();
    expect(await deadlines.closeDue(new Date(now + 6 * DAY))).toBe(0);
    expect(await deadlines.closeDue(new Date(now + 7 * DAY + HOUR))).toBe(1);
    expect(await deadlines.closeDue(new Date(now + 8 * DAY))).toBe(0);
    const closed = (await sellerOrder(order.id)).body as OrderBody;
    expect(closed.status).toBe('closed');
    expect(
      closed.statusChanges.map((change) => [change.fromStatus, change.toStatus, change.actorKind]),
    ).toEqual([
      [null, 'placed', 'buyer'],
      ['placed', 'accepted', 'seller'],
      ['accepted', 'shipped', 'seller'],
      ['shipped', 'delivered', 'seller'],
      ['delivered', 'closed', 'system'],
    ]);
    const closing = (await orderEvents(order.id)).filter(
      (row) => row.event_type === 'orders.OrderClosed',
    );
    expect(closing).toHaveLength(1);
    expect(closing[0]?.actor).toBeNull();
  });

  it('frees the held stock when an order is rejected or cancelled, and puts it back after a failed delivery', async () => {
    const before = await stock(nileAmoxi.id);

    const cancelled = await placeNile(5);
    const byBuyer = await buyerCancel(cancelled.id, { version: 1, reason: ' Ordered twice ' });
    expect(byBuyer.status, JSON.stringify(byBuyer.body)).toBe(200);
    expect(byBuyer.body as OrderBody).toMatchObject({ status: 'cancelled', nextStatuses: [] });
    expect((await buyerCancel(cancelled.id, { version: 2 })).status).toBe(409);
    const seen = (await sellerOrder(cancelled.id)).body as OrderBody;
    expect(seen.statusChanges.at(-1)).toMatchObject({
      actorKind: 'buyer',
      reason: 'Ordered twice',
    });

    const rejected = await placeNile(3);
    const withoutReason = await sellerStep(rejected.id, 'reject', { version: 1 });
    expect(withoutReason.status).toBe(422);
    expect((withoutReason.body as ProblemBody).errors?.[0]?.pointer).toBe('/reason');
    expect((await sellerStep(rejected.id, 'reject', { version: 1, reason: '  ' })).status).toBe(
      422,
    );
    // A new order is rejected, never cancelled, by its seller.
    const wrongWord = await sellerStep(rejected.id, 'cancel', { version: 1, reason: 'No stock' });
    expect(wrongWord.status).toBe(409);
    expect((wrongWord.body as ProblemBody).code).toBe('orders.invalid_status_transition');
    const rejection = await sellerStep(rejected.id, 'reject', {
      version: 1,
      reason: 'The batch expires too soon',
    });
    expect(rejection.status, JSON.stringify(rejection.body)).toBe(200);
    const rejectedEvent = (await orderEvents(rejected.id)).find(
      (row) => row.event_type === 'orders.OrderRejected',
    );
    expect(rejectedEvent?.payload).toMatchObject({ reason: 'The batch expires too soon' });

    const sellerCancelled = await placeNile(2);
    await walk(sellerCancelled.id, [
      ['accept', {}],
      ['cancel', { reason: 'The buyer asked by phone' }],
    ]);
    const buyerAfterAccept = await placeNile(1);
    await walk(buyerAfterAccept.id, [['accept', {}]]);
    expect((await buyerCancel(buyerAfterAccept.id, { version: 2 })).status).toBe(200);

    const failed = await placeNile(6);
    await walk(failed.id, [
      ['accept', {}],
      ['ship', {}],
    ]);
    expect(((await sellerOrder(failed.id)).body as OrderBody).shipment).toMatchObject({
      courierName: null,
      trackingNumber: null,
    });
    await deliverOrderEvents(failed.id);
    expect(await reservations(failed.id)).toEqual(['committed']);
    expect((await sellerStep(failed.id, 'fail-delivery', { version: 3 })).status).toBe(422);
    await walk(failed.id, [['fail-delivery', { reason: 'The clinic was closed' }]]);

    // A failed delivery heard before its shipping still puts the pack back, once.
    const outOfOrder = await placeNile(1);
    await walk(outOfOrder.id, [
      ['accept', {}],
      ['ship', { courierName: 'Mylerz' }],
      ['fail-delivery', { reason: 'Wrong address' }],
    ]);
    await deliverOrderEvents(outOfOrder.id, true);
    expect(await reservations(outOfOrder.id)).toEqual(['returned']);

    for (const order of [cancelled, rejected, sellerCancelled, buyerAfterAccept]) {
      await deliverOrderEvents(order.id);
      expect(await reservations(order.id)).toEqual(['released']);
    }
    await deliverOrderEvents(failed.id);
    expect(await reservations(failed.id)).toEqual(['returned']);
    // Every pack is back where it was: nothing held, nothing gone.
    expect(await stock(nileAmoxi.id)).toEqual(before);
  });

  it('flags orders the seller leaves waiting or does not ship in time, once each, and follows the settings', async () => {
    const order = await placeNile(2);
    const placedAt = (
      await master<{ placed_at: Date }>('select placed_at from orders.orders where id = $1', [
        order.id,
      ])
    )[0]?.placed_at;
    if (placedAt === undefined) throw new Error('order not found');
    const at = (ms: number) => new Date(placedAt.getTime() + ms);
    expect(
      (
        await master<{ lead_time_days: number }>(
          'select lead_time_days from orders.order_lines where order_id = $1',
          [order.id],
        )
      ).map((row) => row.lead_time_days),
    ).toEqual([3]);

    expect(await deadlines.flagOverdue(at(23 * HOUR))).toEqual({
      not_accepted: 0,
      not_shipped: 0,
    });
    expect(await deadlines.flagOverdue(at(25 * HOUR))).toEqual({
      not_accepted: 1,
      not_shipped: 0,
    });
    expect(await deadlines.flagOverdue(at(26 * HOUR))).toEqual({
      not_accepted: 0,
      not_shipped: 0,
    });
    const reminders = await master<OutboxRow>(
      `select ${OUTBOX_COLUMNS} from orders.outbox_events where event_type = 'orders.OrderOverdue'`,
    );
    expect(reminders).toHaveLength(1);
    expect(reminders[0]).toMatchObject({ aggregate_type: 'overdue_flag', sequence_number: '1' });
    expect(reminders[0]?.payload).toMatchObject({
      orderId: order.id,
      number: order.number,
      sellerId: nile.id,
      kind: 'not_accepted',
      status: 'placed',
      dueAt: at(24 * HOUR).toISOString(),
    });

    const late = await request(server())
      .get(`/v1/sellers/${nile.id}/orders?overdue=not_accepted`)
      .set(bearer(nileOwner));
    expect(late.status).toBe(200);
    expect((late.body as PageBody).items.map((item) => [item.id, item.overdue?.kind])).toEqual([
      [order.id, 'not_accepted'],
    ]);
    const buyerList = await request(server())
      .get(`/v1/organizations/${clinic.id}/orders`)
      .set(bearer(clinicOwner));
    expect((buyerList.body as PageBody).items[0]).not.toHaveProperty('overdue');
    expect((await desk('?overdue=any')).items.map((item) => item.id)).toEqual([order.id]);

    await walk(order.id, [['accept', {}]]);
    expect(((await sellerOrder(order.id)).body as OrderBody).overdue).toBeNull();
    expect((await desk('?overdue=any')).items).toEqual([]);

    // Lead time 3 days: shipping is due three days after the order was placed.
    expect(await deadlines.flagOverdue(at(3 * DAY - HOUR))).toMatchObject({ not_shipped: 0 });
    expect(await deadlines.flagOverdue(at(3 * DAY + HOUR))).toMatchObject({ not_shipped: 1 });
    expect((await desk('?overdue=not_shipped')).items.map((item) => item.overdue)).toEqual([
      {
        kind: 'not_shipped',
        dueAt: at(3 * DAY).toISOString(),
        raisedAt: at(3 * DAY + HOUR).toISOString(),
      },
    ]);
    await walk(order.id, [['ship', {}]]);
    expect((await desk('?overdue=any')).items).toEqual([]);
    expect(
      await master('select kind from orders.overdue_flags where order_id = $1 order by kind', [
        order.id,
      ]),
    ).toEqual([{ kind: 'not_accepted' }, { kind: 'not_shipped' }]);

    // The accept window is a setting: at 48 hours, a day-old order is not late yet.
    await setAcceptHours(48);
    try {
      const patient = await placeNile(1);
      const now = Date.now();
      expect(await deadlines.flagOverdue(new Date(now + 25 * HOUR))).toMatchObject({
        not_accepted: 0,
      });
      expect(await deadlines.flagOverdue(new Date(now + 49 * HOUR))).toMatchObject({
        not_accepted: 1,
      });
      await walk(patient.id, [['reject', { reason: 'Closed for the holiday' }]]);
    } finally {
      await setAcceptHours(24);
    }
    await walk(order.id, [['deliver', {}]]);
  });

  it('gives staff every order with filters, and lets ops move one on someone’s behalf with a reason', async () => {
    const orders = await placeOrders(
      [
        { offerId: storeVitamin.id, quantity: 2 },
        { offerId: nileAmoxi.id, quantity: 1 },
      ],
      [
        { sellerId: store.id, method: 'instapay' },
        { sellerId: nile.id, method: 'cod' },
      ],
    );
    const own = orders.get(store.id);
    const nileOrder = orders.get(nile.id);
    if (own === undefined || nileOrder === undefined) throw new Error('missing orders');
    const checkoutNumber = own.number.split('-')[0] ?? '';

    expect((await request(server()).get('/v1/admin/orders').set(bearer(clinicOwner))).status).toBe(
      403,
    );
    const byCheckout = await desk(`?number=${checkoutNumber}`);
    expect(byCheckout.items.map((item) => item.number).sort()).toEqual(
      [own.number, nileOrder.number].sort(),
    );
    expect((await desk(`?number=${own.number}`)).items.map((item) => item.id)).toEqual([own.id]);
    expect((await desk(`?sellerId=${store.id}`)).items.map((item) => item.id)).toEqual([own.id]);
    expect(
      (await desk(`?status=placed&organizationId=${clinic.id}`)).items
        .map((item) => item.id)
        .sort(),
    ).toEqual([own.id, nileOrder.id].sort());
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
    const tomorrow = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(
      new Date(Date.now() + DAY),
    );
    expect((await desk(`?placedFrom=${today}&placedTo=${today}`)).items.length).toBeGreaterThan(2);
    expect((await desk(`?placedFrom=${tomorrow}`)).items).toEqual([]);
    const first = await desk('?limit=2');
    expect(first.items).toHaveLength(2);
    expect(first.items[0]?.totals.commissionTotal).toBeDefined();
    const second = await desk(`?limit=2&cursor=${first.nextCursor ?? ''}`);
    expect(second.items[0]?.id).not.toBe(first.items[0]?.id);

    expect((await staffStep(own.id, { version: 1, status: 'accepted' })).status).toBe(422);
    expect((await staffStep(own.id, { version: 1, status: 'closed', reason: 'Done' })).status).toBe(
      422,
    );
    const accepted = await staffStep(own.id, {
      version: 1,
      status: 'accepted',
      reason: 'Own stock: the order manager accepts by phone',
    });
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200);
    const seen = accepted.body as OrderBody;
    expect(seen.statusChanges.at(-1)).toMatchObject({
      toStatus: 'accepted',
      actorKind: 'staff',
      changedBy: ops.user.id,
      reason: 'Own stock: the order manager accepts by phone',
    });
    expect(seen.lines[0]?.commissionPercent).toBe('0.00');
    // An InstaPay order ships once its payment is confirmed: staff confirm the platform store's.
    expect(seen).toMatchObject({ awaitingPayment: true, nextStatuses: ['cancelled'] });
    const unpaid = await staffStep(own.id, {
      version: 2,
      status: 'shipped',
      reason: 'Handed to Bosta',
    });
    expect(unpaid.status).toBe(409);
    expect((unpaid.body as ProblemBody).code).toBe('orders.payment_not_confirmed');
    const paid = await request(server())
      .post(`/v1/admin/orders/${own.id}/payment/confirm`)
      .set(bearer(ops))
      .send({ version: 1 });
    expect(paid.status, JSON.stringify(paid.body)).toBe(200);
    const ready = (await request(server()).get(`/v1/admin/orders/${own.id}`).set(bearer(ops)))
      .body as OrderBody;
    expect(ready).toMatchObject({ awaitingPayment: false, nextStatuses: ['shipped', 'cancelled'] });
    const shipped = await staffStep(own.id, {
      version: 2,
      status: 'shipped',
      reason: 'Handed to Bosta',
      courierName: 'Bosta',
      trackingNumber: 'BST-777',
    });
    expect(shipped.status, JSON.stringify(shipped.body)).toBe(200);
    expect((shipped.body as OrderBody).shipment?.courierName).toBe('Bosta');
    const late = await staffStep(own.id, { version: 3, status: 'accepted', reason: 'Undo' });
    expect(late.status).toBe(409);
    expect((late.body as ProblemBody).code).toBe('orders.invalid_status_transition');

    const audit = (await orderEvents(own.id)).filter(
      (row) => row.event_type === 'orders.AuditRecorded',
    );
    expect(audit.map((row) => [row.payload.action, row.actor?.userId])).toEqual([
      ['order.accepted', ops.user.id],
      ['order.shipped', ops.user.id],
    ]);
    expect(audit[1]?.payload).toMatchObject({
      entityType: 'orders.order',
      entityId: own.id,
      changedFields: ['status', 'shipment'],
      before: { status: 'accepted' },
      after: {
        status: 'shipped',
        reason: 'Handed to Bosta',
        courierName: 'Bosta',
        trackingNumber: 'BST-777',
      },
    });

    // Each side reaches only its own orders.
    expect((await sellerOrder(own.id)).status).toBe(404);
    expect((await sellerStep(own.id, 'accept', { version: 3 })).status).toBe(404);
    expect((await sellerOrder(own.id, nileOwner, store.id)).status).toBe(404);
    const strangerCancel = await request(server())
      .post(`/v1/organizations/${clinic.id}/orders/${nileOrder.id}/cancel`)
      .set(bearer(stranger))
      .send({ version: 1 });
    expect(strangerCancel.status).toBe(404);
    const staffView = await request(server())
      .get(`/v1/admin/orders/${nileOrder.id}`)
      .set(bearer(ops));
    expect(staffView.status).toBe(200);
    expect((staffView.body as OrderBody).nextStatuses).toEqual([
      'accepted',
      'rejected',
      'cancelled',
    ]);
    expect(
      (await request(server()).get(`/v1/admin/orders/${randomUUID()}`).set(bearer(ops))).status,
    ).toBe(404);
  });
});
