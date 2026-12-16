import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { formatPrice, Money } from '@vet/money';
import type { Job } from 'bullmq';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/create-app.js';
import { OnSellerApproved } from '../../src/modules/commission/infrastructure/on-seller-approved.js';
import { NOTIFIED_EVENTS } from '../../src/modules/notifications/domain/triggers.js';
import { OnSellerChanged } from '../../src/modules/offers/infrastructure/on-seller-changed.js';
import { OrderDeadlines } from '../../src/modules/orders/application/order-deadlines.js';
import { ORDER_PAYMENT_EVENTS } from '../../src/modules/payments/infrastructure/on-order-step.js';
import { deliveryJobId, type DomainEvent, EventConsumers } from '../../src/shared/events/index.js';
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

interface PaymentBody {
  version: number;
  proofs: { id: string; status: string }[];
}

interface CheckoutBody {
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

const nileApplication = {
  name: 'Nile Vet Supplies',
  legalName: 'Nile Veterinary Supplies LLC',
  commercialRegisterNumber: '123456',
  taxNumber: '123456789',
  regionCode: 'EG-C',
  city: 'Cairo',
  addressLine: '12 Nile Street, Maadi',
};

const price = (amount: string, language: 'ar' | 'en') => formatPrice(Money.of(amount), language);

describe('notifications: the messages about orders and payments', () => {
  let database: TestDatabase;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  const password = 'correct horse battery staple';
  let admin: SessionBody;
  let ops: SessionBody;
  let clinicOwner: SessionBody;
  let clinicBuyer: SessionBody;
  let nileOwner: SessionBody;
  let nileMember: SessionBody;
  let nile: Versioned;
  let amoxi: Versioned;
  let clinic: { id: string };
  let cairo: { id: string };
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

  /** Stands in for the relay and the worker: hands an event to a module's consumer. */
  async function consume(consumer: string, event: DomainEvent): Promise<void> {
    await app.get(EventConsumers).process(consumer, {
      id: deliveryJobId(event.id, consumer),
      data: event,
    } as unknown as Job);
  }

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
        await consume(consumer, event);
        seen.add(row.id);
        events.push(event);
      }
    }
    return events;
  }

  /**
   * Lets the worker catch up: Payments follows the order's steps, then Notifications reads every
   * new order and payment event. Answers the messages those events queued.
   */
  async function catchUp(): Promise<MessageRow[]> {
    await deliver('payments', ['orders.outbox_events'], ORDER_PAYMENT_EVENTS);
    const events = await deliver(
      'notifications',
      ['orders.outbox_events', 'payments.outbox_events'],
      NOTIFIED_EVENTS,
    );
    if (events.length === 0) return [];
    return master<MessageRow>(
      `select user_id, channel, template_key, status, skip_reason, subject, body, language_code
         from notifications.deliveries where event_id = any($1) order by template_key, user_id, channel`,
      [events.map((event) => event.id)],
    );
  }

  /** The email each person got (the people in these tests have an email address and no phone). */
  function emails(rows: readonly MessageRow[], templateKey: string): Map<string, MessageRow> {
    const picked = rows.filter((row) => row.template_key === templateKey);
    for (const row of picked.filter((one) => one.channel === 'sms')) {
      expect(row).toMatchObject({ status: 'skipped', skip_reason: 'no_address' });
    }
    return new Map(
      picked.filter((row) => row.channel === 'email').map((row) => [row.user_id, row]),
    );
  }

  async function adminSeller(id: string): Promise<Versioned> {
    const current = await request(server()).get(`/v1/admin/sellers/${id}`).set(bearer(admin));
    expect(current.status).toBe(200);
    return current.body as Versioned;
  }

  async function placeOrder(method: string, quantity = 1): Promise<{ id: string; number: string }> {
    const added = await request(server())
      .post(`/v1/organizations/${clinic.id}/cart/items`)
      .set(bearer(clinicBuyer))
      .send({ offerId: amoxi.id, quantity });
    expect(added.status, JSON.stringify(added.body)).toBe(200);
    const response = await request(server())
      .post(`/v1/organizations/${clinic.id}/checkout`)
      .set(bearer(clinicBuyer))
      .set('Idempotency-Key', randomUUID())
      .send({ addressId: cairo.id, payments: [{ sellerId: nile.id, method }] });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    const order = (response.body as CheckoutBody).orders[0];
    if (order === undefined) throw new Error('no order placed');
    return order;
  }

  async function sellerStep(orderId: string, step: string, body: Record<string, unknown> = {}) {
    const current = await request(server())
      .get(`/v1/sellers/${nile.id}/orders/${orderId}`)
      .set(bearer(nileMember));
    const response = await request(server())
      .post(`/v1/sellers/${nile.id}/orders/${orderId}/${step}`)
      .set(bearer(nileMember))
      .send({ version: (current.body as Versioned).version, ...body });
    expect(response.status, `${step}: ${JSON.stringify(response.body)}`).toBe(200);
  }

  async function payment(orderId: string): Promise<PaymentBody> {
    const response = await request(server())
      .get(`/v1/sellers/${nile.id}/orders/${orderId}/payment`)
      .set(bearer(nileMember));
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return response.body as PaymentBody;
  }

  async function paymentStep(orderId: string, step: string, body: Record<string, unknown> = {}) {
    const response = await request(server())
      .post(`/v1/sellers/${nile.id}/orders/${orderId}/payment/${step}`)
      .set(bearer(nileMember))
      .send({ version: (await payment(orderId)).version, ...body });
    expect(response.status, `${step}: ${JSON.stringify(response.body)}`).toBe(200);
  }

  async function sendProof(orderId: string, reference: string): Promise<void> {
    const response = await request(server())
      .post(`/v1/organizations/${clinic.id}/orders/${orderId}/payment/proofs`)
      .set(bearer(clinicBuyer))
      .set('Idempotency-Key', randomUUID())
      .send({ reference });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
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
    admin = await signUp('admin@order-messages-test.eg', { staffRole: 'admin' });
    ops = await signUp('ops@order-messages-test.eg', { staffRole: 'ops' });
    clinicOwner = await signUp('owner@order-messages-test.eg');
    clinicBuyer = await signUp('buyer@order-messages-test.eg', { language: 'en' });
    nileOwner = await signUp('nile@order-messages-test.eg');
    nileMember = await signUp('packer@order-messages-test.eg', { language: 'en' });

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
    const product = created.body as Versioned;
    const published = await request(server())
      .post(`/v1/admin/catalog/products/${product.id}/publish`)
      .set(bearer(admin))
      .send({ version: product.version });
    expect(published.status, JSON.stringify(published.body)).toBe(200);

    const applied = await request(server())
      .post('/v1/sellers')
      .set(bearer(nileOwner))
      .send(nileApplication);
    expect(applied.status, JSON.stringify(applied.body)).toBe(201);
    const nileId = (applied.body as Versioned).id;
    const zoned = await request(server())
      .put(`/v1/admin/sellers/${nileId}/delivery-zones`)
      .set(bearer(admin))
      .send({
        zones: [{ regionCode: 'EG-C', mode: 'self', fee: '15' }],
        version: (await adminSeller(nileId)).version,
      });
    expect(zoned.status, JSON.stringify(zoned.body)).toBe(200);
    const approved = await request(server())
      .post(`/v1/admin/sellers/${nileId}/approve`)
      .set(bearer(admin))
      .send({ version: (await adminSeller(nileId)).version });
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    nile = approved.body as Versioned;
    for (const row of await master<OutboxRow>(
      `select ${OUTBOX_COLUMNS} from sellers.outbox_events where aggregate_id = $1 and event_type like 'sellers.Seller%' order by sequence_number`,
      [nile.id],
    )) {
      await app.get(OnSellerChanged).handle(toEvent(row));
      if (row.event_type === 'sellers.SellerApproved') {
        await app.get(OnSellerApproved).handle(toEvent(row));
      }
    }
    await master(
      "insert into sellers.members (seller_id, user_id, role) values ($1, $2, 'member')",
      [nile.id, nileMember.user.id],
    );
    const instapay = await request(server())
      .put(`/v1/sellers/${nile.id}/payment-methods/instapay`)
      .set(bearer(nileOwner))
      .send({ address: 'nile.vet@instapay', version: 0 });
    expect(instapay.status, JSON.stringify(instapay.body)).toBe(200);
    const listed = await request(server())
      .post(`/v1/sellers/${nile.id}/offers`)
      .set(bearer(nileOwner))
      .send({ productId: product.id, unitPrice: '100', onHand: 100 });
    expect(listed.status, JSON.stringify(listed.body)).toBe(201);
    amoxi = listed.body as Versioned;

    const createdClinic = await request(server())
      .post('/v1/organizations')
      .set(bearer(clinicOwner))
      .send({ name: 'عيادة الأمل', buyerType: 'clinic', taxNumber: '987654321' });
    expect(createdClinic.status, JSON.stringify(createdClinic.body)).toBe(201);
    clinic = createdClinic.body as { id: string };
    await master(
      "insert into organizations.members (organization_id, user_id, role) values ($1, $2, 'member')",
      [clinic.id, clinicBuyer.user.id],
    );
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
    // The seller and organization events of the set-up are not what this file is about.
    await deliver('notifications', ['orders.outbox_events'], NOTIFIED_EVENTS);
  });

  afterAll(async () => {
    await app.close();
    await database.drop();
  });

  it("walks an InstaPay order from the store's team to the buyer and back, in each person's language", async () => {
    const order = await placeOrder('instapay', 2);
    const total = '215.00'; // two packs at 100 and a delivery fee of 15

    // A new order: the store's whole team, each in their language, with the price written for each.
    const placed = await catchUp();
    const toStore = emails(placed, 'order_placed');
    expect([...toStore.keys()].sort()).toEqual([nileOwner.user.id, nileMember.user.id].sort());
    expect(toStore.get(nileMember.user.id)).toMatchObject({
      language_code: 'en',
      subject: `New order ${order.number}`,
      body: `New order ${order.number} from عيادة الأمل: 1 item, ${price(total, 'en')}, paid by InstaPay. Accept or reject it from your orders page.`,
    });
    expect(toStore.get(nileOwner.user.id)?.language_code).toBe('ar');
    expect(toStore.get(nileOwner.user.id)?.body).toContain(
      `صنف واحد بإجمالي ${price(total, 'ar')}`,
    );
    expect(placed.filter((row) => row.template_key !== 'order_placed')).toEqual([]);

    // Accepted: the buyer (the member who checked out, and the owner) learns where to pay.
    await sellerStep(order.id, 'accept');
    const accepted = emails(await catchUp(), 'order_accepted');
    expect([...accepted.keys()].sort()).toEqual([clinicOwner.user.id, clinicBuyer.user.id].sort());
    expect(accepted.get(clinicBuyer.user.id)?.body).toBe(
      `Nile Vet Supplies accepted order ${order.number}. Transfer ${price(total, 'en')} by InstaPay to nile.vet@instapay, then send the transfer reference from the order page: the order ships once the store confirms the money.`,
    );
    expect(accepted.get(clinicOwner.user.id)?.body).toContain('إلى nile.vet@instapay');

    // A proof reaches the store; a rejected one goes back to the buyer with the reason.
    await sendProof(order.id, 'TX-0001');
    const submitted = emails(await catchUp(), 'payment_proof_submitted');
    expect(submitted.get(nileMember.user.id)?.body).toBe(
      `عيادة الأمل sent proof of an InstaPay transfer of ${price(total, 'en')} for order ${order.number}. Check that the money arrived, then confirm the payment or reject the proof on the order page.`,
    );
    const proofId = (await payment(order.id)).proofs[0]?.id;
    const rejected = await request(server())
      .post(`/v1/sellers/${nile.id}/orders/${order.id}/payment/proofs/${proofId ?? ''}/reject`)
      .set(bearer(nileMember))
      .send({ reason: 'No transfer with this reference' });
    expect(rejected.status, JSON.stringify(rejected.body)).toBe(200);
    const proofRejected = emails(await catchUp(), 'payment_proof_rejected');
    expect(proofRejected.get(clinicBuyer.user.id)?.body).toBe(
      `Nile Vet Supplies could not match your InstaPay transfer proof for order ${order.number} (${price(total, 'en')}). Check the transfer and send the proof again from the order page. Reason: No transfer with this reference`,
    );

    // The store confirms the money, ships with a courier and delivers.
    await sendProof(order.id, 'TX-0002');
    await catchUp();
    await paymentStep(order.id, 'confirm');
    const confirmed = emails(await catchUp(), 'payment_confirmed');
    expect(confirmed.get(clinicBuyer.user.id)?.body).toBe(
      `Nile Vet Supplies confirmed your InstaPay transfer of ${price(total, 'en')} for order ${order.number}. The store can now ship it.`,
    );
    await sellerStep(order.id, 'ship', { courierName: 'Bosta' });
    const shipped = await catchUp();
    expect(emails(shipped, 'order_shipped').get(clinicBuyer.user.id)?.body).toBe(
      `Nile Vet Supplies shipped order ${order.number}. Courier: Bosta.`,
    );
    expect(emails(shipped, 'order_shipped').get(clinicOwner.user.id)?.body).toBe(
      `شحن متجر Nile Vet Supplies طلبكم رقم ${order.number}. شركة الشحن: Bosta.`,
    );
    await sellerStep(order.id, 'deliver');
    const delivered = await catchUp();
    expect([...emails(delivered, 'order_delivered').keys()]).toHaveLength(2);
    // An InstaPay payment was confirmed before: delivering it sends no payment message.
    expect(delivered.map((row) => row.template_key)).not.toContain('payment_confirmed');

    // The worker may hand an event twice: nothing more is queued.
    const before = await master<{ count: string }>('select count(*) from notifications.deliveries');
    const shippedEvent = (
      await master<OutboxRow>(
        `select ${OUTBOX_COLUMNS} from orders.outbox_events where aggregate_id = $1 and event_type = 'orders.OrderShipped'`,
        [order.id],
      )
    )[0];
    if (shippedEvent === undefined) throw new Error('no OrderShipped event');
    await consume('notifications', toEvent(shippedEvent));
    expect(
      await master<{ count: string }>('select count(*) from notifications.deliveries'),
    ).toEqual(before);
  });

  it('sends a shipping message with the tracking number, and nothing for cash confirmed at the door', async () => {
    const order = await placeOrder('cod');
    await catchUp();
    await sellerStep(order.id, 'accept');
    const accepted = emails(await catchUp(), 'order_accepted');
    expect(accepted.get(clinicBuyer.user.id)?.body).toBe(
      `Nile Vet Supplies accepted order ${order.number}. Pay ${price('115.00', 'en')} in cash when it arrives.`,
    );
    await sellerStep(order.id, 'ship', { courierName: 'Aramex', trackingNumber: 'AX-9917' });
    expect(emails(await catchUp(), 'order_shipped').get(clinicBuyer.user.id)?.body).toBe(
      `Nile Vet Supplies shipped order ${order.number}. Courier: Aramex. Tracking number: AX-9917`,
    );
    await sellerStep(order.id, 'deliver');
    const delivered = await catchUp();
    // The delivery confirmed the cash (payments.PaymentConfirmed): the delivery message is enough.
    expect([...new Set(delivered.map((row) => row.template_key))]).toEqual(['order_delivered']);
    expect(emails(delivered, 'order_delivered').get(clinicBuyer.user.id)?.body).toBe(
      `Order ${order.number} from Nile Vet Supplies was delivered. Thank you for ordering. If an item arrived defective or expired, contact the store.`,
    );
  });

  it("tells the store when the buyer cancels, and both sides when staff act in the store's name", async () => {
    const byBuyer = await placeOrder('cod');
    await catchUp();
    const current = await request(server())
      .get(`/v1/organizations/${clinic.id}/orders/${byBuyer.id}`)
      .set(bearer(clinicBuyer));
    const cancelled = await request(server())
      .post(`/v1/organizations/${clinic.id}/orders/${byBuyer.id}/cancel`)
      .set(bearer(clinicBuyer))
      .send({ version: (current.body as Versioned).version });
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200);
    const fromBuyer = await catchUp();
    expect([...new Set(fromBuyer.map((row) => row.template_key))]).toEqual([
      'order_cancelled_by_buyer',
    ]);
    expect(emails(fromBuyer, 'order_cancelled_by_buyer').get(nileMember.user.id)?.body).toBe(
      `عيادة الأمل cancelled order ${byBuyer.number}, and the packs held for it are on sale again.`,
    );

    const byStaff = await placeOrder('cod');
    await catchUp();
    const desk = await request(server()).get(`/v1/admin/orders/${byStaff.id}`).set(bearer(ops));
    const step = await request(server())
      .post(`/v1/admin/orders/${byStaff.id}/status`)
      .set(bearer(ops))
      .send({
        version: (desk.body as Versioned).version,
        status: 'cancelled',
        reason: 'The buyer asked us by phone',
      });
    expect(step.status, JSON.stringify(step.body)).toBe(200);
    const fromStaff = await catchUp();
    expect(emails(fromStaff, 'order_cancelled').get(clinicBuyer.user.id)?.body).toBe(
      `The platform team cancelled order ${byStaff.number}. You can order the items again from the order page. Reason: The buyer asked us by phone`,
    );
    const toStore = emails(fromStaff, 'order_changed_by_staff');
    expect(toStore.get(nileMember.user.id)?.body).toBe(
      `The platform team cancelled order ${byStaff.number}. Reason: The buyer asked us by phone`,
    );
    expect(toStore.get(nileOwner.user.id)?.body).toBe(
      `قام فريق المنصة بإلغاء الطلب رقم ${byStaff.number}. السبب: The buyer asked us by phone`,
    );
  });

  it('tells the store a refund is owed when a paid order ends, and the buyer when it is made', async () => {
    const order = await placeOrder('instapay');
    await catchUp();
    await sellerStep(order.id, 'accept');
    await sendProof(order.id, 'TX-0100');
    await paymentStep(order.id, 'confirm');
    await catchUp();
    await sellerStep(order.id, 'cancel', { reason: 'The courier cannot reach your area' });
    const ended = await catchUp();
    expect(emails(ended, 'order_cancelled').get(clinicBuyer.user.id)?.body).toBe(
      `Nile Vet Supplies cancelled order ${order.number}. You can order the items again from the order page. Reason: The courier cannot reach your area`,
    );
    expect(emails(ended, 'payment_refund_due').get(nileMember.user.id)?.body).toBe(
      `Order ${order.number} from عيادة الأمل was cancelled, but its payment of ${price('115.00', 'en')} came in. Send the money back to the buyer and record the refund on the order page.`,
    );
    await paymentStep(order.id, 'refund', { reference: 'IPN-7731' });
    const refunded = emails(await catchUp(), 'payment_refunded');
    expect(refunded.get(clinicBuyer.user.id)?.body).toBe(
      `Nile Vet Supplies sent back ${price('115.00', 'en')} for order ${order.number}. Transfer reference: IPN-7731`,
    );
    expect(refunded.get(clinicOwner.user.id)?.body).toBe(
      `أعاد متجر Nile Vet Supplies مبلغ ${price('115.00', 'ar')} الخاص بالطلب رقم ${order.number}. رقم التحويل: IPN-7731`,
    );
  });

  it("reminds the store's team of a late order, and writes to the owners alone once the buyer left", async () => {
    const order = await placeOrder('cod');
    await catchUp();
    const flagged = await app
      .get(OrderDeadlines)
      .flagOverdue(new Date(Date.now() + 25 * 60 * 60 * 1000));
    expect(flagged.not_accepted).toBeGreaterThanOrEqual(1);
    const late = emails(await catchUp(), 'order_overdue');
    expect(late.get(nileMember.user.id)?.body).toBe(
      `Order ${order.number} from عيادة الأمل is late: it is still waiting for you to accept or reject it. Please take care of it today.`,
    );
    expect(late.get(nileOwner.user.id)?.body).toBe(
      `الطلب رقم ${order.number} من عيادة الأمل متأخر: ما زال ينتظر قبولكم أو رفضكم. يُرجى التعامل معه اليوم.`,
    );

    // The member who placed it leaves the clinic: the next message goes to the owners only.
    await master('delete from organizations.members where organization_id = $1 and user_id = $2', [
      clinic.id,
      clinicBuyer.user.id,
    ]);
    await sellerStep(order.id, 'reject', { reason: 'Out of stock until next week' });
    const rejected = emails(await catchUp(), 'order_rejected');
    expect([...rejected.keys()]).toEqual([clinicOwner.user.id]);
    expect(rejected.get(clinicOwner.user.id)?.body).toBe(
      `اعتذر متجر Nile Vet Supplies عن تنفيذ طلبكم رقم ${order.number}، ويمكنكم إعادة طلب الأصناف نفسها من صفحة الطلب. السبب: Out of stock until next week`,
    );
  });
});
