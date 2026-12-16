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
  detail: string;
  params?: Record<string, unknown>;
}

interface InvoiceBody {
  orderId: string;
  number: string;
  status: string;
  deliveredAt: string;
  seller: { legalName: string | null; address: { addressLine: string } | null };
}

interface OutboxRow {
  id: string;
  event_type: string;
  schema_version: number;
  aggregate_type: string;
  aggregate_id: string;
  sequence_number: string;
  payload: Record<string, unknown>;
  occurred_at: Date;
}

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

const nileApplication = {
  name: 'Nile Vet Supplies',
  legalName: 'Nile Veterinary Supplies LLC',
  commercialRegisterNumber: '123456',
  taxNumber: '123456789',
  regionCode: 'EG-GZ',
  city: 'Giza',
  addressLine: '12 Nile Street, Dokki',
};

describe('order invoices: one document in Arabic and English for the buyer, the store and staff', () => {
  let database: TestDatabase;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  const password = 'correct horse battery staple';
  let admin: SessionBody;
  let ops: SessionBody;
  let clinicOwner: SessionBody;
  let nileOwner: SessionBody;
  let stranger: SessionBody;
  let nile: Versioned;
  let amoxiOffer: Versioned;
  let amoxi: Versioned;
  let clinic: { id: string };
  let cairo: { id: string };
  let invoiced: { id: string; number: string; invoice: InvoiceBody };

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

  /** Hands the seller's events to Commission (terms) and Offers (its copy of the seller), as the worker would. */
  async function deliverSellerEvents(sellerId: string): Promise<void> {
    const rows = await master<OutboxRow>(
      `select id, event_type, schema_version, aggregate_type, aggregate_id, sequence_number, payload, occurred_at
         from sellers.outbox_events where aggregate_id = $1 and event_type like 'sellers.Seller%' order by sequence_number`,
      [sellerId],
    );
    for (const row of rows) {
      const event = {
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
      await app.get(OnSellerChanged).handle(event);
      if (row.event_type === 'sellers.SellerApproved') {
        await app.get(OnSellerApproved).handle(event);
      }
    }
  }

  async function adminSeller(id: string): Promise<Versioned> {
    const current = await request(server()).get(`/v1/admin/sellers/${id}`).set(bearer(admin));
    expect(current.status).toBe(200);
    return current.body as Versioned;
  }

  async function placeOrder(quantity: number): Promise<{ id: string; number: string }> {
    const added = await request(server())
      .post(`/v1/organizations/${clinic.id}/cart/items`)
      .set(bearer(clinicOwner))
      .send({ offerId: amoxiOffer.id, quantity });
    expect(added.status, JSON.stringify(added.body)).toBe(200);
    const response = await request(server())
      .post(`/v1/organizations/${clinic.id}/checkout`)
      .set(bearer(clinicOwner))
      .set('Idempotency-Key', randomUUID())
      .send({ addressId: cairo.id, payments: [{ sellerId: nile.id, method: 'cod' }] });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    const [order] = (response.body as { orders: { id: string; number: string }[] }).orders;
    if (order === undefined) throw new Error('the checkout placed no order');
    return order;
  }

  async function step(orderId: string, name: string, body: Record<string, unknown> = {}) {
    const current = await request(server())
      .get(`/v1/sellers/${nile.id}/orders/${orderId}`)
      .set(bearer(nileOwner));
    expect(current.status).toBe(200);
    const response = await request(server())
      .post(`/v1/sellers/${nile.id}/orders/${orderId}/${name}`)
      .set(bearer(nileOwner))
      .send({ version: (current.body as Versioned).version, ...body });
    expect(response.status, `${name}: ${JSON.stringify(response.body)}`).toBe(200);
  }

  const buyerInvoice = (orderId: string, who = clinicOwner, organizationId = clinic.id) =>
    request(server())
      .get(`/v1/organizations/${organizationId}/orders/${orderId}/invoice`)
      .set(bearer(who));
  const sellerInvoice = (orderId: string, who = nileOwner) =>
    request(server()).get(`/v1/sellers/${nile.id}/orders/${orderId}/invoice`).set(bearer(who));
  const staffInvoice = (orderId: string, who = ops) =>
    request(server()).get(`/v1/admin/orders/${orderId}/invoice`).set(bearer(who));

  beforeAll(async () => {
    database = await createTestDatabase();
    process.env.AUTH_TOKEN_SECRET = 'a-test-secret-that-is-long-enough-for-hs256';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
    admin = await signUp('admin@invoice-test.eg', 'admin');
    ops = await signUp('ops@invoice-test.eg', 'ops');
    clinicOwner = await signUp('clinic@invoice-test.eg');
    nileOwner = await signUp('nile@invoice-test.eg');
    stranger = await signUp('stranger@invoice-test.eg');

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
        categoryId: (category.body as { id: string }).id,
        barcode: '6221234567890',
        packQuantity: 100,
        packUnitCode: 'ml',
        translations: {
          ar: { name: 'أموكسيسيلين حقن', description: 'مضاد حيوي.' },
          en: { name: 'Amoxicillin injection', description: 'An antibiotic.' },
        },
      });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const published = await request(server())
      .post(`/v1/admin/catalog/products/${(created.body as Versioned).id}/publish`)
      .set(bearer(admin))
      .send({ version: (created.body as Versioned).version });
    expect(published.status, JSON.stringify(published.body)).toBe(200);
    amoxi = published.body as Versioned;

    const applied = await request(server())
      .post('/v1/sellers')
      .set(bearer(nileOwner))
      .send(nileApplication);
    expect(applied.status, JSON.stringify(applied.body)).toBe(201);
    const nileId = (applied.body as Versioned).id;
    const zones = await request(server())
      .put(`/v1/admin/sellers/${nileId}/delivery-zones`)
      .set(bearer(admin))
      .send({
        zones: [{ regionCode: 'EG-C', mode: 'courier', fee: '30' }],
        version: (await adminSeller(nileId)).version,
      });
    expect(zones.status, JSON.stringify(zones.body)).toBe(200);
    const approved = await request(server())
      .post(`/v1/admin/sellers/${nileId}/approve`)
      .set(bearer(admin))
      .send({ version: (await adminSeller(nileId)).version });
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    nile = approved.body as Versioned;
    await deliverSellerEvents(nile.id);

    const offered = await request(server())
      .post(`/v1/sellers/${nile.id}/offers`)
      .set(bearer(nileOwner))
      .send({ productId: amoxi.id, unitPrice: '100.50', leadTimeDays: 2, onHand: 100 });
    expect(offered.status, JSON.stringify(offered.body)).toBe(201);
    amoxiOffer = offered.body as Versioned;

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

  it('answers the invoice once the order is delivered, the same for the buyer, the store and staff, with the store as it was at the sale', async () => {
    const order = await placeOrder(4);

    const early = await buyerInvoice(order.id);
    expect(early.status).toBe(409);
    expect(early.body as ProblemBody).toMatchObject({
      code: 'orders.invoice_not_available',
      params: { status: 'placed' },
    });
    expect((early.body as ProblemBody).detail).toContain('تصدر فاتورة الطلب بعد تسليمه');
    const english = await request(server())
      .get(`/v1/organizations/${clinic.id}/orders/${order.id}/invoice?lang=en`)
      .set(bearer(clinicOwner));
    expect((english.body as ProblemBody).detail).toBe(
      'An order has an invoice once it is delivered, and this one is waiting for the seller.',
    );

    await step(order.id, 'accept');
    await step(order.id, 'ship', { courierName: 'Bosta', trackingNumber: 'BST-1' });
    const shipped = await sellerInvoice(order.id);
    expect(shipped.status).toBe(409);
    expect((shipped.body as ProblemBody).params).toEqual({ status: 'shipped' });
    await step(order.id, 'deliver');

    // The store renames itself and moves after the sale: the invoice keeps what the order copied.
    const profile = await request(server())
      .patch(`/v1/sellers/${nile.id}`)
      .set(bearer(nileOwner))
      .send({
        legalName: 'Nile Veterinary Holdings',
        addressLine: '1 New Street',
        version: (await adminSeller(nile.id)).version,
      });
    expect(profile.status, JSON.stringify(profile.body)).toBe(200);

    const [delivery] = await master<{ created_at: Date }>(
      "select created_at from orders.status_changes where order_id = $1 and to_status = 'delivered'",
      [order.id],
    );
    if (delivery === undefined) throw new Error('the delivery is not in the history');
    const [placing] = await master<{ placed_at: Date }>(
      'select placed_at from orders.orders where id = $1',
      [order.id],
    );
    if (placing === undefined) throw new Error('the order is missing');

    const response = await buyerInvoice(order.id);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    expect(response.body).toEqual({
      orderId: order.id,
      number: order.number,
      status: 'delivered',
      placedAt: placing.placed_at.toISOString(),
      deliveredAt: delivery.created_at.toISOString(),
      paymentMethod: 'cod',
      languages: ['ar', 'en'],
      seller: {
        id: nile.id,
        storeName: 'Nile Vet Supplies',
        legalName: 'Nile Veterinary Supplies LLC',
        taxNumber: '123456789',
        commercialRegisterNumber: '123456',
        address: {
          regionCode: 'EG-GZ',
          regionNames: { ar: 'الجيزة', en: 'Giza' },
          city: 'Giza',
          addressLine: '12 Nile Street, Dokki',
        },
        isPlatform: false,
      },
      buyer: { organizationId: clinic.id, name: 'عيادة الأمل', taxNumber: '987654321' },
      shipTo: {
        regionCode: 'EG-C',
        regionNames: { ar: 'القاهرة', en: 'Cairo' },
        city: 'القاهرة',
        addressLine: '5 شارع فؤاد',
        contactName: 'د. منى',
        phone: '+201012345678',
      },
      lines: [
        {
          position: 1,
          productId: amoxi.id,
          itemCode: '6221234567890',
          productNames: { ar: 'أموكسيسيلين حقن', en: 'Amoxicillin injection' },
          packQuantity: 100,
          packUnit: { code: 'ml', names: { ar: 'مل', en: 'ml' } },
          quantity: 4,
          unitPrice: '100.50',
          lineTotal: '402.00',
          vatPercent: '14.00',
          vatAmount: null,
        },
      ],
      totals: {
        linesTotal: '402.00',
        vatTotal: '0.00',
        deliveryFee: '30.00',
        roundingAmount: '0.00',
        totalDue: '432.00',
      },
      claimWindowDays: 7,
    });

    // The same document whoever reads it, and never the commission.
    const fromStore = await sellerInvoice(order.id);
    expect(fromStore.status).toBe(200);
    expect(fromStore.body).toEqual(response.body);
    const fromStaff = await staffInvoice(order.id);
    expect(fromStaff.status).toBe(200);
    expect(fromStaff.body).toEqual(response.body);
    expect(JSON.stringify(response.body)).not.toMatch(/commission/i);

    invoiced = { ...order, invoice: response.body as InvoiceBody };
  });

  it('keeps the invoice from anyone outside the order, and from staff without the ops role', async () => {
    expect((await buyerInvoice(invoiced.id, stranger)).status).toBe(404);
    expect((await buyerInvoice(invoiced.id, nileOwner)).status).toBe(404);
    expect((await sellerInvoice(invoiced.id, clinicOwner)).status).toBe(404);
    expect((await sellerInvoice(invoiced.id, stranger)).status).toBe(404);
    expect((await staffInvoice(invoiced.id, clinicOwner)).status).toBe(403);
    expect((await staffInvoice(randomUUID())).status).toBe(404);

    // Another organization of the same person does not reach the order either.
    const other = await request(server())
      .post('/v1/organizations')
      .set(bearer(clinicOwner))
      .send({ name: 'عيادة النور', buyerType: 'clinic' });
    expect(other.status, JSON.stringify(other.body)).toBe(201);
    expect(
      (await buyerInvoice(invoiced.id, clinicOwner, (other.body as { id: string }).id)).status,
    ).toBe(404);
  });

  it('has no invoice for an order that ended without a delivery', async () => {
    const order = await placeOrder(1);
    await step(order.id, 'reject', { reason: 'Out of stock at the warehouse' });
    const response = await buyerInvoice(order.id);
    expect(response.status).toBe(409);
    expect(response.body as ProblemBody).toMatchObject({
      code: 'orders.invoice_not_available',
      params: { status: 'rejected' },
    });
  });

  it('keeps the invoice, dated by the delivery, once the claim window closes the order', async () => {
    expect(await app.get(OrderDeadlines).closeDue(new Date(Date.now() + 7 * DAY + HOUR))).toBe(1);
    const response = await staffInvoice(invoiced.id);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ...invoiced.invoice, status: 'closed' });
  });
});
