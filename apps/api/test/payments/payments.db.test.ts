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
import {
  ORDER_PAYMENT_EVENTS,
  OnOrderStep,
} from '../../src/modules/payments/infrastructure/on-order-step.js';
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
  errors?: { code: string; pointer?: string }[];
}

interface ProofBody {
  id: string;
  reference: string | null;
  file: { contentType: string; sizeBytes: number } | null;
  status: string;
  rejectionReason: string | null;
  reviewedAt: string | null;
}

interface PaymentBody {
  id: string;
  orderId: string;
  orderNumber: string;
  sellerId: string;
  sellerIsPlatform: boolean;
  method: string;
  amount: string;
  status: string;
  instapayAddress: string | null;
  confirmedAt: string | null;
  confirmedByKind: string | null;
  closedReason: string | null;
  refundedAt: string | null;
  refundReference: string | null;
  proofs: ProofBody[];
  nextActions: string[];
  version: number;
}

interface PaymentPage {
  items: PaymentBody[];
  nextCursor: string | null;
}

interface MethodsBody {
  cod: boolean;
  instapay: { address: string | null; version: number; updatedAt: string | null };
}

interface OrderBody {
  id: string;
  status: string;
  version: number;
  awaitingPayment: boolean;
  nextStatuses: string[];
}

interface CheckoutBody {
  id: string;
  orders: {
    id: string;
    number: string;
    sellerId: string;
    paymentId: string;
    instapayAddress: string | null;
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
  actor: { userId: string } | null;
  occurred_at: Date;
}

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

describe('payments: InstaPay addresses, proofs, confirmation, refunds and the ship gate', () => {
  let database: TestDatabase;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  const password = 'correct horse battery staple';
  const uploads = new Set<string>();
  let admin: SessionBody;
  let ops: SessionBody;
  let clinicOwner: SessionBody;
  let nileOwner: SessionBody;
  let nileMember: SessionBody;
  let stranger: SessionBody;
  let store: Versioned;
  let nile: Versioned;
  let nileAmoxi: Versioned;
  let storeVitamin: Versioned;
  let clinic: { id: string };
  let cairo: { id: string };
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

  /** Hands the order's events Payments has not seen yet to its consumer, as the worker would. */
  async function deliverOrderEvents(orderId: string): Promise<void> {
    const rows = await master<OutboxRow>(
      `select ${OUTBOX_COLUMNS} from orders.outbox_events where aggregate_id = $1 order by sequence_number`,
      [orderId],
    );
    for (const row of rows) {
      if (!(ORDER_PAYMENT_EVENTS as readonly string[]).includes(row.event_type)) continue;
      if (delivered.has(row.id)) continue;
      await app.get(OnOrderStep).handle(envelope(row));
      delivered.add(row.id);
    }
  }

  async function redeliverOrderEvents(orderId: string): Promise<void> {
    const rows = await master<OutboxRow>(
      `select ${OUTBOX_COLUMNS} from orders.outbox_events where aggregate_id = $1 order by sequence_number`,
      [orderId],
    );
    for (const row of rows) {
      if ((ORDER_PAYMENT_EVENTS as readonly string[]).includes(row.event_type)) {
        await app.get(OnOrderStep).handle(envelope(row));
      }
    }
  }

  async function paymentEvents(aggregateId: string): Promise<OutboxRow[]> {
    return master<OutboxRow>(
      `select ${OUTBOX_COLUMNS} from payments.outbox_events where aggregate_id = $1 order by sequence_number, event_type`,
      [aggregateId],
    );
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

  /** Checks out the clinic's cart; answers each seller's order with its payment. */
  async function placeOrders(
    lines: { offerId: string; quantity: number }[],
    payments: { sellerId: string; method: string }[],
  ): Promise<Map<string, CheckoutBody['orders'][number]>> {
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

  async function placeOne(
    offerId: string,
    sellerId: string,
    method: string,
  ): Promise<CheckoutBody['orders'][number]> {
    const order = (await placeOrders([{ offerId, quantity: 1 }], [{ sellerId, method }])).get(
      sellerId,
    );
    if (order === undefined) throw new Error('no order placed');
    return order;
  }

  const buyerPath = (orderId: string) => `/v1/organizations/${clinic.id}/orders/${orderId}/payment`;
  const sellerPath = (orderId: string, sellerId = nile.id) =>
    `/v1/sellers/${sellerId}/orders/${orderId}/payment`;
  const staffPath = (orderId: string) => `/v1/admin/orders/${orderId}/payment`;

  async function read(path: string, who: SessionBody): Promise<PaymentBody> {
    const response = await request(server()).get(path).set(bearer(who));
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return response.body as PaymentBody;
  }

  const post = (path: string, who: SessionBody, body: Record<string, unknown>) =>
    request(server()).post(path).set(bearer(who)).send(body);

  const sendProof = (orderId: string, body: Record<string, unknown>, key?: string) => {
    const call = request(server())
      .post(`${buyerPath(orderId)}/proofs`)
      .set(bearer(clinicOwner));
    return (key === undefined ? call : call.set('Idempotency-Key', key)).send(body);
  };

  async function orderStep(
    orderId: string,
    step: string,
    body: Record<string, unknown> = {},
  ): Promise<OrderBody> {
    const current = await request(server())
      .get(`/v1/sellers/${nile.id}/orders/${orderId}`)
      .set(bearer(nileOwner));
    expect(current.status).toBe(200);
    const response = await request(server())
      .post(`/v1/sellers/${nile.id}/orders/${orderId}/${step}`)
      .set(bearer(nileOwner))
      .send({ version: (current.body as OrderBody).version, ...body });
    expect(response.status, `${step}: ${JSON.stringify(response.body)}`).toBe(200);
    return response.body as OrderBody;
  }

  async function setNileInstapay(address: string | null): Promise<MethodsBody> {
    const current = await request(server())
      .get(`/v1/sellers/${nile.id}/payment-methods`)
      .set(bearer(nileOwner));
    const response = await request(server())
      .put(`/v1/sellers/${nile.id}/payment-methods/instapay`)
      .set(bearer(nileOwner))
      .send({ address, version: (current.body as MethodsBody).instapay.version });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return response.body as MethodsBody;
  }

  beforeAll(async () => {
    database = await createTestDatabase();
    process.env.AUTH_TOKEN_SECRET = 'a-test-secret-that-is-long-enough-for-hs256';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(OBJECT_STORAGE)
      .useValue({
        head: (key: string) =>
          Promise.resolve(
            uploads.has(key) ? { contentType: 'image/png', sizeBytes: 2048 } : undefined,
          ),
        read: () => Promise.resolve(undefined),
        write: () => Promise.resolve(),
        delete: () => Promise.resolve(),
        signedDownloadUrl: (key: string) =>
          Promise.resolve({ url: `https://files.test/${key}`, expiresAt: new Date() }),
        createUploadPolicy: () => Promise.reject(new Error('not in this test')),
      })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
    admin = await signUp('admin@payments-test.eg', 'admin');
    ops = await signUp('ops@payments-test.eg', 'ops');
    clinicOwner = await signUp('clinic@payments-test.eg');
    nileOwner = await signUp('nile@payments-test.eg');
    nileMember = await signUp('packer@payments-test.eg');
    stranger = await signUp('stranger@payments-test.eg');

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

    const applied = await request(server())
      .post('/v1/sellers')
      .set(bearer(nileOwner))
      .send(nileApplication);
    expect(applied.status, JSON.stringify(applied.body)).toBe(201);
    const nileId = (applied.body as Versioned).id;
    await zones(nileId, [{ regionCode: 'EG-C', mode: 'self', fee: '0' }]);
    nile = await approve(nileId);
    await deliverSellerEvents(nile.id);
    await master(
      "insert into sellers.members (seller_id, user_id, role) values ($1, $2, 'member')",
      [nile.id, nileMember.user.id],
    );

    nileAmoxi = await offer(`/v1/sellers/${nile.id}/offers`, nileOwner, {
      productId: amoxi.id,
      unitPrice: '100',
      onHand: 100,
    });
    storeVitamin = await offer(`/v1/admin/sellers/${store.id}/offers`, admin, {
      productId: vitamin.id,
      unitPrice: '50',
      onHand: 50,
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

  it('lets owners and admins set where InstaPay money goes, and checkout offers InstaPay only then', async () => {
    const methodsPath = `/v1/sellers/${nile.id}/payment-methods`;
    const none = await request(server()).get(methodsPath).set(bearer(nileMember));
    expect(none.status).toBe(200);
    expect(none.body).toEqual({
      cod: true,
      instapay: { address: null, version: 0, updatedAt: null },
    });
    expect((await request(server()).get(methodsPath).set(bearer(stranger))).status).toBe(404);
    const byMember = await request(server())
      .put(`${methodsPath}/instapay`)
      .set(bearer(nileMember))
      .send({ address: 'nile@instapay', version: 0 });
    expect(byMember.status).toBe(403);

    const added = await request(server())
      .post(`/v1/organizations/${clinic.id}/cart/items`)
      .set(bearer(clinicOwner))
      .send({ offerId: nileAmoxi.id, quantity: 1 });
    expect(added.status).toBe(200);
    const cart = added.body as { groups: { paymentMethods: string[]; lines: { id: string }[] }[] };
    expect(cart.groups[0]?.paymentMethods).toEqual(['cod']);
    const refused = await request(server())
      .post(`/v1/organizations/${clinic.id}/checkout`)
      .set(bearer(clinicOwner))
      .set('Idempotency-Key', randomUUID())
      .send({ addressId: cairo.id, payments: [{ sellerId: nile.id, method: 'instapay' }] });
    expect(refused.status).toBe(422);
    expect((refused.body as ProblemBody).errors).toEqual([
      expect.objectContaining({
        code: 'checkout.payment_method_unavailable',
        pointer: '/payments/0/method',
      }),
    ]);

    const phone = await request(server())
      .put(`${methodsPath}/instapay`)
      .set(bearer(nileOwner))
      .send({ address: '+20 10 1234 5678', version: 0 });
    expect(phone.status, JSON.stringify(phone.body)).toBe(200);
    expect((phone.body as MethodsBody).instapay).toMatchObject({
      address: '01012345678',
      version: 1,
    });
    const invalid = await request(server())
      .put(`${methodsPath}/instapay`)
      .set(bearer(nileOwner))
      .send({ address: 'nile at instapay', version: 1 });
    expect(invalid.status).toBe(422);
    expect(invalid.body as ProblemBody).toMatchObject({
      code: 'payments.invalid_instapay_address',
      errors: [{ pointer: '/address', code: 'payments.invalid_instapay_address' }],
    });
    const stale = await request(server())
      .put(`${methodsPath}/instapay`)
      .set(bearer(nileOwner))
      .send({ address: 'nile.vet@instapay', version: 0 });
    expect(stale.status).toBe(409);
    expect((stale.body as ProblemBody).code).toBe('common.version_conflict');
    expect((await setNileInstapay('Nile.Vet@InstaPay')).instapay).toMatchObject({
      address: 'nile.vet@instapay',
      version: 2,
    });
    const withInstapay = await request(server())
      .get(`/v1/organizations/${clinic.id}/cart`)
      .set(bearer(clinicOwner));
    expect(
      (withInstapay.body as { groups: { paymentMethods: string[] }[] }).groups[0]?.paymentMethods,
    ).toEqual(['cod', 'instapay']);
    const lineId = cart.groups[0]?.lines[0]?.id ?? '';
    expect(
      (
        await request(server())
          .delete(`/v1/organizations/${clinic.id}/cart/items/${lineId}`)
          .set(bearer(clinicOwner))
      ).status,
    ).toBe(200);

    // Admins set any seller's address, the platform store's included; ops only read.
    const byOps = await request(server())
      .put(`/v1/admin/sellers/${store.id}/payment-methods/instapay`)
      .set(bearer(ops))
      .send({ address: 'grepti@instapay', version: 0 });
    expect(byOps.status).toBe(403);
    const storeSet = await request(server())
      .put(`/v1/admin/sellers/${store.id}/payment-methods/instapay`)
      .set(bearer(admin))
      .send({ address: 'grepti@instapay', version: 0 });
    expect(storeSet.status, JSON.stringify(storeSet.body)).toBe(200);
    const nileForStaff = await request(server())
      .get(`/v1/admin/sellers/${nile.id}/payment-methods`)
      .set(bearer(ops));
    expect((nileForStaff.body as MethodsBody).instapay.address).toBe('nile.vet@instapay');
    expect(
      (
        await request(server())
          .get(`/v1/admin/sellers/${randomUUID()}/payment-methods`)
          .set(bearer(ops))
      ).status,
    ).toBe(404);

    // Turning InstaPay off and on again; the audit log keeps masked addresses only.
    expect((await setNileInstapay(null)).instapay).toMatchObject({ address: null, version: 3 });
    expect((await setNileInstapay('nile.vet@instapay')).instapay.version).toBe(4);
    const audit = await paymentEvents(nile.id);
    expect(audit.map((row) => [row.payload.action, row.actor?.userId])).toEqual([
      ['instapay_account.set', nileOwner.user.id],
      ['instapay_account.set', nileOwner.user.id],
      ['instapay_account.turned_off', nileOwner.user.id],
      ['instapay_account.set', nileOwner.user.id],
    ]);
    expect(audit[1]?.payload).toMatchObject({
      before: { address: '010*****678' },
      after: { address: 'ni***@instapay' },
    });
    expect(JSON.stringify(audit)).not.toContain('01012345678');
    expect(JSON.stringify(audit)).not.toContain('nile.vet@instapay');
  });

  it('takes the buyer’s InstaPay proofs once per key, and the seller rejects one and confirms the transfer before shipping', async () => {
    const order = (
      await placeOrders(
        [{ offerId: nileAmoxi.id, quantity: 2 }],
        [{ sellerId: nile.id, method: 'instapay' }],
      )
    ).get(nile.id);
    if (order === undefined) throw new Error('no Nile order');
    expect(order.instapayAddress).toBe('nile.vet@instapay');

    const pending = await read(buyerPath(order.id), clinicOwner);
    expect(pending).toMatchObject({
      id: order.paymentId,
      orderNumber: order.number,
      method: 'instapay',
      amount: '200.00',
      status: 'pending',
      instapayAddress: 'nile.vet@instapay',
      proofs: [],
      nextActions: ['submit_proof'],
      version: 1,
    });
    expect((await read(sellerPath(order.id), nileMember)).nextActions).toEqual(['confirm']);
    expect((await request(server()).get(buyerPath(order.id)).set(bearer(stranger))).status).toBe(
      404,
    );
    expect(
      (await request(server()).get(sellerPath(order.id, store.id)).set(bearer(nileOwner))).status,
    ).toBe(404);

    // The order waits for the money: accepted, it cannot ship yet.
    const accepted = await orderStep(order.id, 'accept');
    expect(accepted).toMatchObject({ awaitingPayment: true, nextStatuses: ['cancelled'] });
    const early = await request(server())
      .post(`/v1/sellers/${nile.id}/orders/${order.id}/ship`)
      .set(bearer(nileOwner))
      .send({ version: accepted.version });
    expect(early.status).toBe(409);
    expect((early.body as ProblemBody).code).toBe('orders.payment_not_confirmed');

    // Proofs: a key each, the reference, a file in the bucket, or both.
    expect((await sendProof(order.id, { reference: 'TX-1001' })).status).toBe(400);
    const empty = await sendProof(order.id, {}, randomUUID());
    expect(empty.status).toBe(422);
    expect((empty.body as ProblemBody).code).toBe('payments.proof_empty');
    const screenshot = `payment-proofs/2026/12/${randomUUID()}.png`;
    const notUploaded = await sendProof(order.id, { uploadKey: screenshot }, randomUUID());
    expect(notUploaded.status).toBe(422);
    expect((notUploaded.body as ProblemBody).code).toBe('payments.proof_upload_missing');
    const wrongKind = await sendProof(
      order.id,
      { uploadKey: `product-images/2026/12/${randomUUID()}.png` },
      randomUUID(),
    );
    expect(wrongKind.status).toBe(422);

    const first = await sendProof(order.id, { reference: 'TX-1001' }, 'proof-key-0001');
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    expect((first.body as PaymentBody).proofs).toEqual([
      expect.objectContaining({ reference: 'TX-1001', file: null, status: 'submitted' }),
    ]);
    const replay = await sendProof(order.id, { reference: 'TX-1001' }, 'proof-key-0001');
    expect(replay.status).toBe(201);
    expect(replay.headers['idempotent-replayed']).toBe('true');
    expect(replay.body).toEqual(first.body);
    const reused = await sendProof(order.id, { reference: 'TX-1002' }, 'proof-key-0001');
    expect(reused.status).toBe(422);
    expect((reused.body as ProblemBody).code).toBe('common.idempotency_key_reused');

    uploads.add(screenshot);
    const withFile = await sendProof(
      order.id,
      { reference: 'TX-1002', uploadKey: screenshot },
      'proof-key-0002',
    );
    expect(withFile.status, JSON.stringify(withFile.body)).toBe(201);
    const proofs = (withFile.body as PaymentBody).proofs;
    expect(proofs[1]).toMatchObject({
      reference: 'TX-1002',
      file: { contentType: 'image/png', sizeBytes: 2048 },
      status: 'submitted',
    });
    const again = await sendProof(order.id, { uploadKey: screenshot }, 'proof-key-0003');
    expect(again.status).toBe(409);
    expect((again.body as ProblemBody).code).toBe('payments.proof_already_attached');

    const [byReference, byFile] = proofs;
    if (byReference === undefined || byFile === undefined) throw new Error('missing proofs');
    const link = await request(server())
      .get(`${sellerPath(order.id)}/proofs/${byFile.id}/file-url`)
      .set(bearer(nileMember));
    expect(link.status).toBe(200);
    expect((link.body as { url: string }).url).toBe(`https://files.test/${screenshot}`);
    expect(
      (
        await request(server())
          .get(`${buyerPath(order.id)}/proofs/${byReference.id}/file-url`)
          .set(bearer(clinicOwner))
      ).status,
    ).toBe(404);

    // The seller rejects the proof that does not show the money, then confirms the transfer.
    const seen = await read(sellerPath(order.id), nileOwner);
    expect(seen.nextActions).toEqual(['confirm', 'reject_proof']);
    const rejected = await post(
      `${sellerPath(order.id)}/proofs/${byReference.id}/reject`,
      nileOwner,
      {
        reason: 'No transfer with this reference',
      },
    );
    expect(rejected.status, JSON.stringify(rejected.body)).toBe(200);
    expect((rejected.body as PaymentBody).proofs[0]).toMatchObject({
      status: 'rejected',
      rejectionReason: 'No transfer with this reference',
    });
    const twice = await post(`${sellerPath(order.id)}/proofs/${byReference.id}/reject`, nileOwner, {
      reason: 'Again',
    });
    expect(twice.status).toBe(409);
    expect((twice.body as ProblemBody).code).toBe('payments.proof_not_open');
    expect(
      (
        await post(`${sellerPath(order.id)}/proofs/${randomUUID()}/reject`, nileOwner, {
          reason: 'Unknown',
        })
      ).status,
    ).toBe(404);

    const stale = await post(`${sellerPath(order.id)}/confirm`, nileOwner, { version: 2 });
    expect(stale.status).toBe(409);
    expect((stale.body as ProblemBody).code).toBe('common.version_conflict');
    const confirmed = await post(`${sellerPath(order.id)}/confirm`, nileMember, { version: 1 });
    expect(confirmed.status, JSON.stringify(confirmed.body)).toBe(200);
    expect(confirmed.body as PaymentBody).toMatchObject({
      status: 'confirmed',
      confirmedByKind: 'seller',
      version: 2,
      nextActions: [],
    });
    expect((confirmed.body as PaymentBody).proofs.map((proof) => proof.status)).toEqual([
      'rejected',
      'accepted',
    ]);
    const repeat = await post(`${sellerPath(order.id)}/confirm`, nileOwner, { version: 2 });
    expect(repeat.status).toBe(409);
    expect(repeat.body as ProblemBody).toMatchObject({
      code: 'payments.invalid_status_transition',
      params: { status: 'confirmed', to: 'confirmed' },
    });
    expect((await read(buyerPath(order.id), clinicOwner)).nextActions).toEqual([]);
    const late = await sendProof(order.id, { reference: 'TX-1003' }, randomUUID());
    expect(late.status).toBe(409);
    expect((late.body as ProblemBody).code).toBe('payments.proof_not_expected');

    const ready = await request(server())
      .get(`/v1/sellers/${nile.id}/orders/${order.id}`)
      .set(bearer(nileOwner));
    expect(ready.body as OrderBody).toMatchObject({
      awaitingPayment: false,
      nextStatuses: ['shipped', 'cancelled'],
    });
    await orderStep(order.id, 'ship');

    const events = await paymentEvents(order.paymentId);
    expect(events.map((row) => [row.event_type, Number(row.sequence_number)])).toEqual([
      ['payments.PaymentOpened', 1],
      ['payments.AuditRecorded', 2],
      ['payments.PaymentConfirmed', 2],
    ]);
    expect(events[2]?.payload).toMatchObject({
      orderId: order.id,
      orderNumber: order.number,
      method: 'instapay',
      amount: '200.00',
      status: 'confirmed',
      confirmedByKind: 'seller',
    });
    expect(events[1]?.actor?.userId).toBe(nileMember.user.id);
    expect(JSON.stringify(events)).not.toContain('nile.vet@instapay');
    const proofEvents = await paymentEvents(byReference.id);
    expect(proofEvents.map((row) => row.event_type)).toEqual([
      'payments.PaymentProofSubmitted',
      'payments.AuditRecorded',
      'payments.PaymentProofRejected',
    ]);
    expect(proofEvents[2]?.payload).toMatchObject({
      orderId: order.id,
      status: 'rejected',
      hasReference: true,
      hasFile: false,
      rejectionReason: 'No transfer with this reference',
    });
    expect(proofEvents[1]?.payload).toMatchObject({
      action: 'payment_proof.rejected',
      after: { status: 'rejected', reason: 'No transfer with this reference' },
    });
  });

  it("confirms a marketplace seller's cash on delivery when the order is delivered", async () => {
    const order = await placeOne(nileAmoxi.id, nile.id, 'cod');
    const pending = await read(sellerPath(order.id), nileOwner);
    expect(pending).toMatchObject({
      method: 'cod',
      status: 'pending',
      instapayAddress: null,
      nextActions: [],
    });
    const byHand = await post(`${sellerPath(order.id)}/confirm`, nileOwner, { version: 1 });
    expect(byHand.status).toBe(409);
    expect((byHand.body as ProblemBody).code).toBe('payments.cod_confirmed_by_delivery');
    const proof = await sendProof(order.id, { reference: 'CASH' }, randomUUID());
    expect(proof.status).toBe(409);
    expect(proof.body as ProblemBody).toMatchObject({
      code: 'payments.proof_not_expected',
      params: { method: 'cod', status: 'pending' },
    });

    // Cash on delivery ships unpaid; the delivery confirms it.
    expect((await orderStep(order.id, 'accept')).nextStatuses).toEqual(['shipped', 'cancelled']);
    await orderStep(order.id, 'ship');
    await deliverOrderEvents(order.id);
    expect((await read(sellerPath(order.id), nileOwner)).status).toBe('pending');
    await orderStep(order.id, 'deliver');
    await deliverOrderEvents(order.id);
    const paid = await read(buyerPath(order.id), clinicOwner);
    expect(paid).toMatchObject({ status: 'confirmed', confirmedByKind: 'delivery', version: 2 });
    await redeliverOrderEvents(order.id);
    expect((await read(buyerPath(order.id), clinicOwner)).version).toBe(2);
    const events = await paymentEvents(order.paymentId);
    expect(events.map((row) => row.event_type)).toEqual([
      'payments.PaymentOpened',
      'payments.PaymentConfirmed',
    ]);
  });

  it('fails a pending payment and owes back a confirmed one when the order ends, and records refunds', async () => {
    // A pending InstaPay order is cancelled; the buyer transferred anyway and proves it.
    const cancelled = await placeOne(nileAmoxi.id, nile.id, 'instapay');
    const cancel = await request(server())
      .post(`/v1/organizations/${clinic.id}/orders/${cancelled.id}/cancel`)
      .set(bearer(clinicOwner))
      .send({ version: 1 });
    expect(cancel.status, JSON.stringify(cancel.body)).toBe(200);
    await deliverOrderEvents(cancelled.id);
    const failed = await read(sellerPath(cancelled.id), nileOwner);
    expect(failed).toMatchObject({
      status: 'failed',
      closedReason: 'order_cancelled',
      confirmedAt: null,
      version: 2,
      nextActions: ['confirm'],
    });
    expect((await read(buyerPath(cancelled.id), clinicOwner)).nextActions).toEqual([
      'submit_proof',
    ]);
    expect((await sendProof(cancelled.id, { reference: 'TX-2001' }, randomUUID())).status).toBe(
      201,
    );
    const owed = await post(`${sellerPath(cancelled.id)}/confirm`, nileOwner, { version: 2 });
    expect(owed.status, JSON.stringify(owed.body)).toBe(200);
    expect(owed.body as PaymentBody).toMatchObject({
      status: 'refund_due',
      closedReason: 'order_cancelled',
      confirmedByKind: 'seller',
      nextActions: ['refund'],
    });
    expect((owed.body as PaymentBody).proofs[0]?.status).toBe('accepted');
    const refunded = await post(`${sellerPath(cancelled.id)}/refund`, nileOwner, {
      version: 3,
      reference: 'RF-55',
    });
    expect(refunded.status, JSON.stringify(refunded.body)).toBe(200);
    expect(refunded.body as PaymentBody).toMatchObject({
      status: 'refunded',
      refundReference: 'RF-55',
      nextActions: [],
    });
    expect((refunded.body as PaymentBody).refundedAt).not.toBeNull();
    const twice = await post(`${sellerPath(cancelled.id)}/refund`, nileOwner, { version: 4 });
    expect(twice.status).toBe(409);
    expect((twice.body as ProblemBody).code).toBe('payments.invalid_status_transition');
    const audit = (await paymentEvents(cancelled.paymentId)).filter(
      (row) => row.event_type === 'payments.AuditRecorded',
    );
    expect(audit.map((row) => row.payload.action)).toEqual([
      'payment.refund_due',
      'payment.refunded',
    ]);
    expect(audit[1]?.payload).toMatchObject({
      before: { status: 'refund_due' },
      after: { status: 'refunded', refundReference: 'RF-55' },
    });

    // A confirmed InstaPay order the seller cancels is owed back.
    const paidThenCancelled = await placeOne(nileAmoxi.id, nile.id, 'instapay');
    expect(
      (await post(`${sellerPath(paidThenCancelled.id)}/confirm`, nileOwner, { version: 1 })).status,
    ).toBe(200);
    await orderStep(paidThenCancelled.id, 'accept');
    await orderStep(paidThenCancelled.id, 'cancel', { reason: 'Damaged in the store' });
    await deliverOrderEvents(paidThenCancelled.id);
    await redeliverOrderEvents(paidThenCancelled.id);
    expect(await read(buyerPath(paidThenCancelled.id), clinicOwner)).toMatchObject({
      status: 'refund_due',
      closedReason: 'order_cancelled',
      version: 3,
    });
    const plain = await post(`${sellerPath(paidThenCancelled.id)}/refund`, nileOwner, {
      version: 3,
    });
    expect(plain.status, JSON.stringify(plain.body)).toBe(200);
    expect((plain.body as PaymentBody).refundReference).toBeNull();

    // Cash never collected: a rejected order and a failed delivery fail their payments.
    const rejected = await placeOne(nileAmoxi.id, nile.id, 'cod');
    await orderStep(rejected.id, 'reject', { reason: 'Out of stock' });
    const notDelivered = await placeOne(nileAmoxi.id, nile.id, 'cod');
    await orderStep(notDelivered.id, 'accept');
    await orderStep(notDelivered.id, 'ship');
    await orderStep(notDelivered.id, 'fail-delivery', { reason: 'Nobody at the clinic' });
    await deliverOrderEvents(rejected.id);
    await deliverOrderEvents(notDelivered.id);
    expect(await read(sellerPath(rejected.id), nileOwner)).toMatchObject({
      status: 'failed',
      closedReason: 'order_rejected',
      nextActions: [],
    });
    expect(await read(sellerPath(notDelivered.id), nileOwner)).toMatchObject({
      status: 'failed',
      closedReason: 'delivery_failed',
    });
    const cashAfterAll = await post(`${sellerPath(rejected.id)}/confirm`, nileOwner, {
      version: 2,
    });
    expect(cashAfterAll.status).toBe(409);
    expect(cashAfterAll.body as ProblemBody).toMatchObject({
      code: 'payments.invalid_status_transition',
      params: { status: 'failed', to: 'confirmed' },
    });
  });

  it("keeps staff to the platform store's payments and gives them the payments desk", async () => {
    const own = await placeOne(storeVitamin.id, store.id, 'cod');
    const ownInstapay = await placeOne(storeVitamin.id, store.id, 'instapay');
    expect(ownInstapay.instapayAddress).toBe('grepti@instapay');
    expect((await sendProof(ownInstapay.id, { reference: 'TX-3001' }, randomUUID())).status).toBe(
      201,
    );

    expect(
      (await request(server()).get('/v1/admin/payments').set(bearer(clinicOwner))).status,
    ).toBe(403);
    const desk = async (query: string): Promise<PaymentPage> => {
      const response = await request(server()).get(`/v1/admin/payments${query}`).set(bearer(ops));
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      return response.body as PaymentPage;
    };
    expect((await desk('?ownStock=true')).items.map((item) => item.orderId)).toEqual([
      ownInstapay.id,
      own.id,
    ]);
    expect((await desk('?ownStock=false')).items.every((item) => item.sellerId === nile.id)).toBe(
      true,
    );
    expect((await desk('?proofSubmitted=true')).items.map((item) => item.orderId)).toEqual([
      ownInstapay.id,
    ]);
    expect(
      (await desk(`?sellerId=${store.id}&method=cod&status=pending`)).items.map(
        (item) => item.orderId,
      ),
    ).toEqual([own.id]);
    const first = await desk('?limit=2');
    expect(first.items).toHaveLength(2);
    const second = await desk(`?limit=2&cursor=${first.nextCursor ?? ''}`);
    expect(second.items[0]?.id).not.toBe(first.items[1]?.id);
    expect(second.items.length).toBeGreaterThan(0);

    const ownView = await read(staffPath(ownInstapay.id), ops);
    expect(ownView.nextActions).toEqual(['confirm', 'reject_proof']);
    const nilePayments = await request(server())
      .get(`/v1/sellers/${nile.id}/payments?status=refunded`)
      .set(bearer(nileOwner));
    const marketplace = (nilePayments.body as PaymentPage).items[0];
    if (marketplace === undefined) throw new Error('no refunded Nile payment');
    expect((await read(staffPath(marketplace.orderId), ops)).nextActions).toEqual([]);
    const notOurs = await post(`${staffPath(marketplace.orderId)}/refund`, ops, {
      version: marketplace.version,
    });
    expect(notOurs.status).toBe(409);
    expect((notOurs.body as ProblemBody).code).toBe('payments.not_own_stock');

    // Ops confirm the cash the courier collected and the platform's InstaPay transfer.
    const cash = await post(`${staffPath(own.id)}/confirm`, ops, { version: 1 });
    expect(cash.status, JSON.stringify(cash.body)).toBe(200);
    expect(cash.body as PaymentBody).toMatchObject({
      status: 'confirmed',
      confirmedByKind: 'staff',
    });
    const transfer = await post(`${staffPath(ownInstapay.id)}/confirm`, ops, { version: 1 });
    expect(transfer.status, JSON.stringify(transfer.body)).toBe(200);
    expect((transfer.body as PaymentBody).proofs[0]?.status).toBe('accepted');
    const audit = (await paymentEvents(own.paymentId)).filter(
      (row) => row.event_type === 'payments.AuditRecorded',
    );
    expect(audit.map((row) => [row.payload.action, row.actor?.userId])).toEqual([
      ['payment.confirmed', ops.user.id],
    ]);

    // Each side lists its own payments.
    const mine = await request(server())
      .get(`/v1/organizations/${clinic.id}/payments?method=instapay`)
      .set(bearer(clinicOwner));
    expect(mine.status).toBe(200);
    expect((mine.body as PaymentPage).items.every((item) => item.method === 'instapay')).toBe(true);
    expect(
      (await request(server()).get(`/v1/organizations/${clinic.id}/payments`).set(bearer(stranger)))
        .status,
    ).toBe(404);
    const theirs = await request(server())
      .get(`/v1/sellers/${nile.id}/payments`)
      .set(bearer(nileMember));
    expect((theirs.body as PaymentPage).items.every((item) => item.sellerId === nile.id)).toBe(
      true,
    );
  });
});
