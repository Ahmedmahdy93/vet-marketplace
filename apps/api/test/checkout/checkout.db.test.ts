import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/create-app.js';
import { OnSellerApproved } from '../../src/modules/commission/infrastructure/on-seller-approved.js';
import { OnSellerChanged } from '../../src/modules/offers/infrastructure/on-seller-changed.js';
import { IdempotencyCleanup } from '../../src/shared/idempotency/index.js';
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

interface ProblemItem {
  code: string;
  detail: string;
  pointer?: string;
  params?: Record<string, unknown>;
  lineId?: string;
  sellerId?: string;
  productId?: string;
  offerId?: string;
}

interface ProblemBody {
  code: string;
  params?: Record<string, unknown>;
  errors?: ProblemItem[];
}

interface CartLineBody {
  id: string;
  offerId: string;
  productId: string;
  product: { name: string; language: string; slug: string; packQuantity: number | null } | null;
  quantity: number;
  unitPrice: string;
  confirmedUnitPrice: string;
  listUnitPrice: string | null;
  tierMinQuantity: number | null;
  lineTotal: string;
  minOrderQuantity: number | null;
  available: number;
  orderable: boolean;
}

interface CartGroupBody {
  seller: { id: string; name: string | null; minOrderValue: string };
  delivery: { mode: string; fee: string } | null;
  lines: CartLineBody[];
  paymentMethods: string[];
  subtotal: string;
  total: string | null;
}

interface CartBody {
  id: string | null;
  addressId: string | null;
  regionCode: string | null;
  groups: CartGroupBody[];
  lineCount: number;
  itemsTotal: string;
  deliveryTotal: string | null;
  total: string | null;
  issues: ProblemItem[];
  canCheckOut: boolean;
}

interface CheckoutBody {
  id: string;
  number: string;
  orders: {
    id: string;
    number: string;
    sellerId: string;
    sellerName: string;
    paymentMethod: string;
    linesTotal: string;
    deliveryFee: string;
    totalDue: string;
    lineCount: number;
  }[];
  totalDue: string;
}

interface ReorderBody {
  cart: CartBody;
  added: {
    lineId: string;
    offerId: string;
    productId: string;
    quantity: number;
    replacedOfferId: string | null;
  }[];
  skipped: ProblemItem[];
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

describe('checkout: carts, the re-check, one order per seller, idempotency keys', () => {
  let database: TestDatabase;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  const password = 'correct horse battery staple';
  let admin: SessionBody;
  let clinicOwner: SessionBody;
  let clinicMember: SessionBody;
  let nileOwner: SessionBody;
  let farmOwner: SessionBody;
  let store: Versioned;
  let nile: Versioned;
  let amoxi: Versioned;
  let vitamin: Versioned;
  let dewormer: Versioned;
  let spray: Versioned;
  let nileAmoxi: Versioned;
  let storeVitamin: Versioned;
  let nileDewormer: Versioned;
  let storeSpray: Versioned;
  let clinic: { id: string };
  let farm: { id: string };
  let alexandria: { id: string };
  let aswan: { id: string };
  let farmAddress: { id: string };
  let firstCheckout: CheckoutBody;

  async function master<T extends pg.QueryResultRow>(
    text: string,
    values: unknown[] = [],
  ): Promise<T[]> {
    const client = masterClient();
    await client.connect();
    try {
      return (await client.query<T>(text, values)).rows;
    } finally {
      await client.end();
    }
  }

  function masterClient(): pg.Client {
    return new pg.Client({
      host: process.env.DB_HOST ?? 'localhost',
      port: Number.parseInt(process.env.DB_PORT ?? '5432', 10),
      user: process.env.DB_MASTER_USER ?? 'vet',
      password: process.env.DB_MASTER_PASSWORD ?? 'vet',
      database: database.name,
    });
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

  /** Hands the seller's events to Commission (terms) and Offers (its copy of the seller), as the worker would. */
  async function deliverSellerEvents(sellerId: string): Promise<void> {
    const rows = await master<OutboxRow>(
      "select id, event_type, schema_version, aggregate_type, aggregate_id, sequence_number, payload, occurred_at from sellers.outbox_events where aggregate_id = $1 and event_type like 'sellers.Seller%' order by sequence_number",
      [sellerId],
    );
    for (const row of rows) {
      await app.get(OnSellerChanged).handle(envelope(row));
      if (row.event_type === 'sellers.SellerApproved') {
        await app.get(OnSellerApproved).handle(envelope(row));
      }
    }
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

  async function setMinOrderValue(id: string, minOrderValue: string): Promise<void> {
    const current = await adminSeller(id);
    const response = await request(server())
      .patch(`/v1/admin/sellers/${id}`)
      .set(bearer(admin))
      .send({ minOrderValue, version: current.version });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    await deliverSellerEvents(id);
  }

  async function category(name: string): Promise<{ id: string }> {
    const response = await request(server())
      .post('/v1/admin/catalog/terms/categories')
      .set(bearer(admin))
      .send({ translations: { ar: { name: `${name} بالعربية` }, en: { name } } });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return response.body as { id: string };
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

  async function address(
    who: SessionBody,
    organizationId: string,
    regionCode: string,
  ): Promise<{ id: string }> {
    const response = await request(server())
      .post(`/v1/organizations/${organizationId}/addresses`)
      .set(bearer(who))
      .send({
        regionCode,
        city: 'المدينة',
        addressLine: '5 شارع فؤاد',
        contactName: 'د. منى',
        phone: '01012345678',
      });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return response.body as { id: string };
  }

  const cartPath = (organizationId: string) => `/v1/organizations/${organizationId}/cart`;
  const getCart = async (who: SessionBody, organizationId = clinic.id, query = '') => {
    const response = await request(server())
      .get(`${cartPath(organizationId)}${query}`)
      .set(bearer(who));
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return response.body as CartBody;
  };
  const add = (who: SessionBody, offerId: string, quantity: number, organizationId = clinic.id) =>
    request(server())
      .post(`${cartPath(organizationId)}/items`)
      .set(bearer(who))
      .send({ offerId, quantity });
  const checkout = (
    who: SessionBody,
    key: string | undefined,
    body: Record<string, unknown>,
    organizationId = clinic.id,
  ) => {
    const call = request(server())
      .post(`/v1/organizations/${organizationId}/checkout`)
      .set(bearer(who));
    return (key === undefined ? call : call.set('Idempotency-Key', key)).send(body);
  };
  const lineOf = (cart: CartBody, offerId: string): CartLineBody => {
    const line = cart.groups.flatMap((group) => group.lines).find((l) => l.offerId === offerId);
    if (line === undefined) throw new Error(`offer ${offerId} is not in the cart`);
    return line;
  };
  const bothSellers = () => ({
    addressId: alexandria.id,
    payments: [
      { sellerId: nile.id, method: 'cod' },
      { sellerId: store.id, method: 'instapay' },
    ],
  });

  beforeAll(async () => {
    database = await createTestDatabase();
    process.env.AUTH_TOKEN_SECRET = 'a-test-secret-that-is-long-enough-for-hs256';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
    admin = await signUp('admin@checkout-test.eg', 'admin');
    clinicOwner = await signUp('clinic@checkout-test.eg');
    clinicMember = await signUp('vet@checkout-test.eg');
    nileOwner = await signUp('nile@checkout-test.eg');
    farmOwner = await signUp('farm@checkout-test.eg');

    const rate = await request(server())
      .post('/v1/admin/tax-rates')
      .set(bearer(admin))
      .send({ taxCategory: 'standard', vatPercent: '14', startsAt: '2026-01-01' });
    expect(rate.status, JSON.stringify(rate.body)).toBe(201);
    expect(
      (await request(server()).post('/v1/admin/catalog/launch-terms').set(bearer(admin))).status,
    ).toBe(200);
    const medicines = await category('Medicines');
    amoxi = await publishedProduct(medicines.id, 'Amoxicillin');
    vitamin = await publishedProduct(medicines.id, 'Vitamin E');
    dewormer = await publishedProduct(medicines.id, 'Dewormer');
    spray = await publishedProduct(medicines.id, 'Wound Spray');

    const createdStore = await request(server())
      .post('/v1/admin/sellers')
      .set(bearer(admin))
      .send(storeApplication);
    expect(createdStore.status, JSON.stringify(createdStore.body)).toBe(201);
    const storeId = (createdStore.body as Versioned).id;
    await zones(storeId, [
      { regionCode: 'EG-C', mode: 'courier', fee: '25' },
      { regionCode: 'EG-ALX', mode: 'courier', fee: '40' },
    ]);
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
    await zones(nileId, [
      { regionCode: 'EG-C', mode: 'self', fee: '0' },
      { regionCode: 'EG-ALX', mode: 'courier', fee: '45' },
    ]);
    nile = await approve(nileId);
    await deliverSellerEvents(nile.id);

    nileAmoxi = await offer(`/v1/sellers/${nile.id}/offers`, nileOwner, {
      productId: amoxi.id,
      unitPrice: '120',
      priceTiers: [{ minQuantity: 10, unitPrice: '110' }],
      onHand: 50,
    });
    nileDewormer = await offer(`/v1/sellers/${nile.id}/offers`, nileOwner, {
      productId: dewormer.id,
      unitPrice: '30',
      minOrderQuantity: 3,
      onHand: 100,
    });
    storeVitamin = await offer(`/v1/admin/sellers/${store.id}/offers`, admin, {
      productId: vitamin.id,
      unitPrice: '50',
      onHand: 5,
    });
    storeSpray = await offer(`/v1/admin/sellers/${store.id}/offers`, admin, {
      productId: spray.id,
      unitPrice: '20',
      onHand: 1,
    });

    const createdClinic = await request(server())
      .post('/v1/organizations')
      .set(bearer(clinicOwner))
      .send({ name: 'عيادة الأمل', buyerType: 'clinic', taxNumber: '987654321' });
    expect(createdClinic.status, JSON.stringify(createdClinic.body)).toBe(201);
    clinic = createdClinic.body as { id: string };
    await master(
      "insert into organizations.members (organization_id, user_id, role) values ($1, $2, 'member')",
      [clinic.id, clinicMember.user.id],
    );
    alexandria = await address(clinicOwner, clinic.id, 'EG-ALX');
    aswan = await address(clinicOwner, clinic.id, 'EG-ASN');
    const createdFarm = await request(server())
      .post('/v1/organizations')
      .set(bearer(farmOwner))
      .send({ name: 'مزرعة النيل', buyerType: 'farm' });
    expect(createdFarm.status, JSON.stringify(createdFarm.body)).toBe(201);
    farm = createdFarm.body as { id: string };
    farmAddress = await address(farmOwner, farm.id, 'EG-C');
  });

  afterAll(async () => {
    await app.close();
    await database.drop();
  });

  it('answers an empty cart at the default address, to members only', async () => {
    const cart = await getCart(clinicOwner);
    expect(cart).toMatchObject({
      id: null,
      addressId: alexandria.id,
      regionCode: 'EG-ALX',
      groups: [],
      lineCount: 0,
      itemsTotal: '0.00',
      deliveryTotal: '0.00',
      total: '0.00',
      issues: [],
      canCheckOut: false,
    });
    const stranger = await request(server()).get(cartPath(clinic.id)).set(bearer(farmOwner));
    expect(stranger.status).toBe(404);
  });

  it('adds offers grouped by seller, at the tier price for the quantity', async () => {
    const first = await add(clinicOwner, nileAmoxi.id, 4);
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    expect(lineOf(first.body as CartBody, nileAmoxi.id)).toMatchObject({
      quantity: 4,
      unitPrice: '120.00',
      confirmedUnitPrice: '120.00',
      tierMinQuantity: null,
      lineTotal: '480.00',
    });
    expect((await add(clinicOwner, nileAmoxi.id, 6)).status).toBe(200);
    const added = await add(clinicOwner, storeVitamin.id, 2);
    expect(added.status, JSON.stringify(added.body)).toBe(200);
    const cart = added.body as CartBody;
    expect(cart.groups.map((group) => group.seller.id)).toEqual([nile.id, store.id]);
    expect(cart.groups[0]).toMatchObject({
      seller: { name: 'Nile Vet Supplies', minOrderValue: '0.00' },
      delivery: { mode: 'courier', fee: '45.00' },
      subtotal: '1100.00',
      total: '1145.00',
      paymentMethods: ['cod'],
    });
    expect(cart.groups[1]?.paymentMethods).toEqual(['cod', 'instapay']);
    expect(lineOf(cart, nileAmoxi.id)).toMatchObject({
      quantity: 10,
      unitPrice: '110.00',
      confirmedUnitPrice: '110.00',
      listUnitPrice: '120.00',
      tierMinQuantity: 10,
      lineTotal: '1100.00',
      available: 50,
      orderable: true,
      product: { name: 'Amoxicillin بالعربية', language: 'ar', packQuantity: 100 },
    });
    expect(cart.groups[1]).toMatchObject({
      delivery: { mode: 'courier', fee: '40.00' },
      subtotal: '100.00',
      total: '140.00',
    });
    expect(cart).toMatchObject({
      lineCount: 2,
      itemsTotal: '1200.00',
      deliveryTotal: '85.00',
      total: '1285.00',
      issues: [],
      canCheckOut: true,
    });
    const english = await getCart(clinicOwner, clinic.id, '?lang=en');
    expect(lineOf(english, nileAmoxi.id).product).toMatchObject({
      name: 'Amoxicillin',
      language: 'en',
    });
    // Another member of the clinic has a cart of their own.
    expect((await getCart(clinicMember)).lineCount).toBe(0);
  });

  it('refuses an offer that cannot sell and a quantity below its minimum', async () => {
    const below = await add(clinicOwner, nileDewormer.id, 2);
    expect(below.status).toBe(422);
    expect(below.body as ProblemBody).toMatchObject({
      code: 'offers.below_min_quantity',
      params: { minQuantity: 3 },
      errors: [{ pointer: '/quantity', code: 'offers.below_min_quantity' }],
    });
    const unknown = await add(clinicOwner, '0193b3a0-0000-7000-8000-000000000000', 1);
    expect(unknown.status).toBe(409);
    expect((unknown.body as ProblemBody).code).toBe('offers.offer_unavailable');

    const paused = await request(server())
      .post(`/v1/sellers/${nile.id}/offers/${nileDewormer.id}/pause`)
      .set(bearer(nileOwner))
      .send({ version: nileDewormer.version });
    expect(paused.status, JSON.stringify(paused.body)).toBe(200);
    nileDewormer = paused.body as Versioned;
    const refused = await add(clinicOwner, nileDewormer.id, 3);
    expect(refused.status).toBe(409);
    expect(refused.body as ProblemBody).toMatchObject({
      code: 'offers.offer_unavailable',
      errors: [{ pointer: '/offerId', code: 'offers.offer_unavailable' }],
    });
    expect((await add(clinicOwner, nileAmoxi.id, 0)).status).toBe(422);
    expect((await getCart(clinicOwner)).lineCount).toBe(2);
  });

  it('lists changed prices, short stock, the minimum order and delivery as issues until they are fixed', async () => {
    const before = await getCart(clinicOwner);
    const amoxiLine = lineOf(before, nileAmoxi.id);
    const vitaminLine = lineOf(before, storeVitamin.id);

    const repriced = await request(server())
      .patch(`/v1/sellers/${nile.id}/offers/${nileAmoxi.id}`)
      .set(bearer(nileOwner))
      .send({
        unitPrice: '130',
        priceTiers: [{ minQuantity: 10, unitPrice: '115' }],
        version: nileAmoxi.version,
      });
    expect(repriced.status, JSON.stringify(repriced.body)).toBe(200);
    nileAmoxi = repriced.body as Versioned;
    const counted = await request(server())
      .put(`/v1/admin/sellers/${store.id}/offers/${storeVitamin.id}/stock`)
      .set(bearer(admin))
      .send({ onHand: 1, seen: 5 });
    expect(counted.status, JSON.stringify(counted.body)).toBe(200);

    const stale = await getCart(clinicOwner, clinic.id, '?lang=en');
    expect(lineOf(stale, nileAmoxi.id)).toMatchObject({
      unitPrice: '115.00',
      confirmedUnitPrice: '110.00',
      lineTotal: '1150.00',
    });
    expect(stale.canCheckOut).toBe(false);
    expect(stale.issues).toEqual([
      {
        code: 'checkout.price_changed',
        detail:
          'The price changed from 110.00 to 115.00 pounds a pack. Confirm the new price to keep this item.',
        params: { previous: '110.00', current: '115.00' },
        lineId: amoxiLine.id,
      },
      {
        code: 'offers.only_available',
        detail: 'Only 1 pack is available right now.',
        params: { available: 1 },
        lineId: vitaminLine.id,
      },
    ]);

    // Checking out now changes nothing, and the key stays free for the retry.
    const refused = await checkout(clinicOwner, 'clinic-checkout-0001', bothSellers());
    expect(refused.status).toBe(409);
    const problem = refused.body as ProblemBody;
    expect(problem.code).toBe('checkout.cart_out_of_date');
    expect(problem.params).toEqual({ count: 2 });
    expect(problem.errors?.map((item) => [item.code, item.lineId])).toEqual([
      ['checkout.price_changed', amoxiLine.id],
      ['offers.only_available', vitaminLine.id],
    ]);
    expect(await master('select 1 from checkout.idempotency_keys')).toHaveLength(0);
    expect(await master('select 1 from orders.orders')).toHaveLength(0);

    // A price the buyer did not see is not confirmed; the one they saw is.
    const wrong = await request(server())
      .post(`${cartPath(clinic.id)}/confirm-prices`)
      .set(bearer(clinicOwner))
      .send({ lines: [{ lineId: amoxiLine.id, unitPrice: '112.00' }] });
    expect(wrong.status).toBe(200);
    expect(lineOf(wrong.body as CartBody, nileAmoxi.id).confirmedUnitPrice).toBe('110.00');
    const confirmed = await request(server())
      .post(`${cartPath(clinic.id)}/confirm-prices`)
      .set(bearer(clinicOwner))
      .send({ lines: [{ lineId: amoxiLine.id, unitPrice: '115.00' }] });
    expect(lineOf(confirmed.body as CartBody, nileAmoxi.id).confirmedUnitPrice).toBe('115.00');
    const fewer = await request(server())
      .put(`${cartPath(clinic.id)}/items/${vitaminLine.id}`)
      .set(bearer(clinicOwner))
      .send({ quantity: 1 });
    expect(fewer.status, JSON.stringify(fewer.body)).toBe(200);
    expect((fewer.body as CartBody).issues).toEqual([]);

    await setMinOrderValue(nile.id, '2000');
    const small = await getCart(clinicOwner);
    expect(small.issues).toEqual([
      expect.objectContaining({
        code: 'checkout.below_min_order_value',
        params: { minimum: '2000.00', subtotal: '1150.00' },
        sellerId: nile.id,
      }),
    ]);
    await setMinOrderValue(nile.id, '0');

    const far = await request(server())
      .put(`${cartPath(clinic.id)}/address`)
      .set(bearer(clinicOwner))
      .send({ addressId: aswan.id });
    expect(far.status, JSON.stringify(far.body)).toBe(200);
    const farCart = far.body as CartBody;
    expect(farCart.regionCode).toBe('EG-ASN');
    expect(farCart.groups.map((group) => group.delivery)).toEqual([null, null]);
    expect(farCart.total).toBeNull();
    expect(farCart.issues.map((item) => [item.code, item.lineId])).toEqual([
      ['offers.not_delivered_here', amoxiLine.id],
      ['offers.not_delivered_here', vitaminLine.id],
    ]);
    const unknown = await request(server())
      .put(`${cartPath(clinic.id)}/address`)
      .set(bearer(clinicOwner))
      .send({ addressId: farmAddress.id });
    expect(unknown.status).toBe(422);
    expect(unknown.body as ProblemBody).toMatchObject({
      code: 'checkout.unknown_address',
      errors: [{ pointer: '/addressId' }],
    });
    const back = await request(server())
      .put(`${cartPath(clinic.id)}/address`)
      .set(bearer(clinicOwner))
      .send({ addressId: alexandria.id });
    expect((back.body as CartBody).canCheckOut).toBe(true);
  });

  it('places one order per seller, holds the stock and closes the cart, once per key', async () => {
    const response = await checkout(clinicOwner, 'clinic-checkout-0001', bothSellers());
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    expect(response.headers['idempotent-replayed']).toBeUndefined();
    firstCheckout = response.body as CheckoutBody;
    expect(firstCheckout).toMatchObject({
      number: '1001',
      totalDue: '1285.00',
      orders: [
        {
          number: '1001-1',
          sellerId: nile.id,
          sellerName: 'Nile Vet Supplies',
          paymentMethod: 'cod',
          instapayAddress: null,
          linesTotal: '1150.00',
          deliveryFee: '45.00',
          totalDue: '1195.00',
          lineCount: 1,
        },
        {
          number: '1001-2',
          sellerId: store.id,
          sellerName: 'Grepti Store',
          paymentMethod: 'instapay',
          instapayAddress: 'grepti.store@instapay',
          linesTotal: '50.00',
          deliveryFee: '40.00',
          totalDue: '90.00',
          lineCount: 1,
        },
      ],
    });

    // The same key and request answer the saved response, in any language.
    const replay = await checkout(clinicOwner, 'clinic-checkout-0001', bothSellers()).query({
      lang: 'en',
    });
    expect(replay.status).toBe(201);
    expect(replay.headers['idempotent-replayed']).toBe('true');
    expect(replay.body).toEqual(firstCheckout);
    const reused = await checkout(clinicOwner, 'clinic-checkout-0001', {
      ...bothSellers(),
      payments: [
        { sellerId: nile.id, method: 'instapay' },
        { sellerId: store.id, method: 'instapay' },
      ],
    });
    expect(reused.status).toBe(422);
    expect((reused.body as ProblemBody).code).toBe('common.idempotency_key_reused');
    const missing = await checkout(clinicOwner, undefined, bothSellers());
    expect(missing.status).toBe(400);
    expect((missing.body as ProblemBody).code).toBe('common.idempotency_key_missing');
    const invalid = await checkout(clinicOwner, 'short', bothSellers());
    expect(invalid.status).toBe(400);
    expect((invalid.body as ProblemBody).code).toBe('common.idempotency_key_invalid');

    // The cart is closed: another key finds nothing to check out.
    const again = await checkout(clinicOwner, 'clinic-checkout-0002', bothSellers());
    expect(again.status).toBe(409);
    expect((again.body as ProblemBody).code).toBe('checkout.cart_empty');
    expect((await getCart(clinicOwner)).lineCount).toBe(0);

    const orders = await request(server())
      .get(`/v1/organizations/${clinic.id}/orders`)
      .set(bearer(clinicOwner));
    const numbers = (orders.body as { items: { number: string }[] }).items.map((o) => o.number);
    expect(numbers.sort()).toEqual(['1001-1', '1001-2']);
    const holds = await master<{ offer_id: string; quantity: number; status: string }>(
      'select offer_id, quantity, status from offers.stock_reservations order by quantity desc',
    );
    expect(holds).toEqual([
      { offer_id: nileAmoxi.id, quantity: 10, status: 'held' },
      { offer_id: storeVitamin.id, quantity: 1, status: 'held' },
    ]);
    const checkouts = await master<{ number: string; order_count: number; total_due: string }>(
      'select number::text, order_count, total_due::text from checkout.checkouts',
    );
    expect(checkouts).toEqual([{ number: '1001', order_count: 2, total_due: '1285.00000' }]);
    const payments = await master<{
      order_number: string;
      method: string;
      amount: string;
      status: string;
      instapay_address: string | null;
    }>(
      'select order_number, method, amount::text, status, instapay_address from payments.payments order by order_number',
    );
    expect(payments).toEqual([
      {
        order_number: '1001-1',
        method: 'cod',
        amount: '1195.00000',
        status: 'pending',
        instapay_address: null,
      },
      {
        order_number: '1001-2',
        method: 'instapay',
        amount: '90.00000',
        status: 'pending',
        instapay_address: 'grepti.store@instapay',
      },
    ]);
    const opened = await master<{ event_type: string; payload: Record<string, unknown> }>(
      "select event_type, payload from payments.outbox_events where event_type = 'payments.PaymentOpened'",
    );
    expect(opened).toHaveLength(2);
    expect(JSON.stringify(opened)).not.toContain('grepti.store@instapay');
    const events = await master<{ event_type: string; payload: Record<string, unknown> }>(
      'select event_type, payload from checkout.outbox_events',
    );
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      event_type: 'checkout.CheckoutCompleted',
      payload: {
        checkoutId: firstCheckout.id,
        number: '1001',
        organizationId: clinic.id,
        lineCount: 2,
        totalDue: '1285.00',
        orders: [
          { number: '1001-1', sellerId: nile.id, paymentMethod: 'cod', totalDue: '1195.00' },
          { number: '1001-2', sellerId: store.id, paymentMethod: 'instapay', totalDue: '90.00' },
        ],
      },
    });
    expect(JSON.stringify(events[0]?.payload)).not.toContain('01012345678');
  });

  it('asks for one payment method per seller in the cart', async () => {
    expect((await add(clinicMember, nileAmoxi.id, 1)).status).toBe(200);
    const none = await checkout(clinicMember, 'member-checkout-0001', {
      addressId: alexandria.id,
      payments: [],
    });
    expect(none.status).toBe(422);
    expect(none.body as ProblemBody).toMatchObject({
      code: 'common.validation_failed',
      errors: [
        { pointer: '/payments', code: 'checkout.payment_method_missing', sellerId: nile.id },
      ],
    });
    const noInstapay = await checkout(clinicMember, 'member-checkout-0001', {
      addressId: alexandria.id,
      payments: [{ sellerId: nile.id, method: 'instapay' }],
    });
    expect(noInstapay.status).toBe(422);
    expect((noInstapay.body as ProblemBody).errors).toEqual([
      expect.objectContaining({
        pointer: '/payments/0/method',
        code: 'checkout.payment_method_unavailable',
        sellerId: nile.id,
      }),
    ]);
    const stranger = await checkout(clinicMember, 'member-checkout-0001', {
      addressId: alexandria.id,
      payments: [
        { sellerId: nile.id, method: 'cod' },
        { sellerId: store.id, method: 'cod' },
      ],
    });
    expect(stranger.status).toBe(422);
    expect((stranger.body as ProblemBody).errors).toEqual([
      expect.objectContaining({
        pointer: '/payments/1/sellerId',
        code: 'checkout.seller_not_in_cart',
      }),
    ]);
  });

  it('answers a key still in use with 409 and Retry-After, and checks a cart out once under a double submit', async () => {
    const body = {
      addressId: alexandria.id,
      payments: [{ sellerId: nile.id, method: 'cod' }],
    };
    const lockName = `checkout:${clinicMember.user.id}:checkout:member-checkout-0002`;
    const holder = masterClient();
    await holder.connect();
    try {
      await holder.query('select pg_advisory_lock(hashtextextended($1, 0))', [lockName]);
      const busy = await checkout(clinicMember, 'member-checkout-0002', body);
      expect(busy.status).toBe(409);
      expect(busy.headers['retry-after']).toBe('1');
      expect(busy.body as ProblemBody).toMatchObject({
        code: 'common.idempotency_key_in_use',
        params: { retryAfterSeconds: 1 },
      });
    } finally {
      await holder.end();
    }

    const same = await Promise.all([
      checkout(clinicMember, 'member-checkout-0002', body),
      checkout(clinicMember, 'member-checkout-0002', body),
    ]);
    const statuses = same.map((response) => response.status).sort();
    expect([
      [201, 201],
      [201, 409],
    ]).toContainEqual(statuses);
    const created = same.filter((response) => response.status === 201);
    expect(new Set(created.map((response) => (response.body as CheckoutBody).id)).size).toBe(1);
    for (const response of same.filter((r) => r.status === 409)) {
      expect((response.body as ProblemBody).code).toBe('common.idempotency_key_in_use');
    }

    expect((await add(clinicMember, nileAmoxi.id, 1)).status).toBe(200);
    const twoKeys = await Promise.all([
      checkout(clinicMember, 'member-checkout-0003', body),
      checkout(clinicMember, 'member-checkout-0004', body),
    ]);
    expect(twoKeys.map((response) => response.status).sort()).toEqual([201, 409]);
    const loser = twoKeys.find((response) => response.status === 409);
    expect((loser?.body as ProblemBody).code).toBe('checkout.cart_empty');
    const placed = await master<{ n: string }>(
      'select count(*)::text as n from checkout.checkouts where placed_by = $1',
      [clinicMember.user.id],
    );
    expect(placed[0]?.n).toBe('2');
  });

  it('sells the last pack to one of two buyers checking out at once', async () => {
    expect((await add(clinicOwner, storeSpray.id, 1)).status).toBe(200);
    expect((await add(farmOwner, storeSpray.id, 1, farm.id)).status).toBe(200);
    const farmLine = lineOf(await getCart(farmOwner, farm.id), storeSpray.id);
    const clinicLine = lineOf(await getCart(clinicOwner), storeSpray.id);
    const race = await Promise.all([
      checkout(clinicOwner, 'clinic-spray-0001', {
        addressId: alexandria.id,
        payments: [{ sellerId: store.id, method: 'cod' }],
      }),
      checkout(
        farmOwner,
        'farm-spray-0001',
        { addressId: farmAddress.id, payments: [{ sellerId: store.id, method: 'cod' }] },
        farm.id,
      ),
    ]);
    expect(race.map((response) => response.status).sort()).toEqual([201, 409]);
    const loserIndex = race.findIndex((response) => response.status === 409);
    const loser = race[loserIndex]?.body as ProblemBody;
    expect(loser).toMatchObject({ code: 'checkout.cart_out_of_date', params: { count: 1 } });
    expect(loser.errors).toEqual([
      expect.objectContaining({
        code: 'offers.only_available',
        params: { available: 0 },
        lineId: loserIndex === 0 ? clinicLine.id : farmLine.id,
      }),
    ]);
    const level = await master<{ on_hand: number; reserved: number }>(
      'select on_hand, reserved from offers.stock_levels where offer_id = $1',
      [storeSpray.id],
    );
    expect(level).toEqual([{ on_hand: 1, reserved: 1 }]);

    // The loser's line stays in its cart, with the issue; it takes the line out.
    const [who, organizationId, line] =
      loserIndex === 0 ? [clinicOwner, clinic.id, clinicLine] : [farmOwner, farm.id, farmLine];
    const removed = await request(server())
      .delete(`${cartPath(organizationId)}/items/${line.id}`)
      .set(bearer(who));
    expect(removed.status).toBe(200);
  });

  it('asks for verification before ordering while the switch is on', async () => {
    const on = await request(server())
      .put('/v1/admin/features/buyer_verification')
      .set(bearer(admin))
      .send({ enabled: true });
    expect(on.status, JSON.stringify(on.body)).toBe(200);
    try {
      expect((await add(farmOwner, nileAmoxi.id, 1, farm.id)).status).toBe(200);
      const cart = await getCart(farmOwner, farm.id);
      expect(cart.issues.map((item) => item.code)).toContain('checkout.buyer_not_verified');
      const refused = await checkout(
        farmOwner,
        'farm-checkout-0002',
        { addressId: farmAddress.id, payments: [{ sellerId: nile.id, method: 'cod' }] },
        farm.id,
      );
      expect(refused.status).toBe(403);
      expect((refused.body as ProblemBody).code).toBe('checkout.buyer_not_verified');

      // A consumer is never verified, so it orders as it is.
      const createdHome = await request(server())
        .post('/v1/organizations')
        .set(bearer(farmOwner))
        .send({ name: 'بيت سارة', buyerType: 'consumer' });
      expect(createdHome.status, JSON.stringify(createdHome.body)).toBe(201);
      const home = createdHome.body as { id: string };
      await address(farmOwner, home.id, 'EG-C');
      expect((await add(farmOwner, nileAmoxi.id, 1, home.id)).status).toBe(200);
      const homeCart = await getCart(farmOwner, home.id);
      expect(homeCart.issues.map((item) => item.code)).not.toContain('checkout.buyer_not_verified');
    } finally {
      const off = await request(server())
        .put('/v1/admin/features/buyer_verification')
        .set(bearer(admin))
        .send({ enabled: false });
      expect(off.status).toBe(200);
    }
  });

  it('marks a product taken off the catalog, and puts a past order back at today’s offers', async () => {
    expect((await add(clinicOwner, storeVitamin.id, 1)).status).toBe(200);
    const vitaminNow = await request(server())
      .get(`/v1/admin/catalog/products/${vitamin.id}`)
      .set(bearer(admin));
    const unpublished = await request(server())
      .post(`/v1/admin/catalog/products/${vitamin.id}/unpublish`)
      .set(bearer(admin))
      .send({ version: (vitaminNow.body as Versioned).version });
    expect(unpublished.status, JSON.stringify(unpublished.body)).toBe(200);
    const cart = await getCart(clinicOwner);
    const vitaminLine = lineOf(cart, storeVitamin.id);
    expect(vitaminLine.orderable).toBe(false);
    expect(cart.issues).toContainEqual(
      expect.objectContaining({ code: 'checkout.product_unavailable', lineId: vitaminLine.id }),
    );

    // Nile stops selling amoxicillin; the store sells it now, from 12 packs.
    const withdrawn = await request(server())
      .post(`/v1/sellers/${nile.id}/offers/${nileAmoxi.id}/withdraw`)
      .set(bearer(nileOwner))
      .send({ version: nileAmoxi.version });
    expect(withdrawn.status, JSON.stringify(withdrawn.body)).toBe(200);
    const storeAmoxi = await offer(`/v1/admin/sellers/${store.id}/offers`, admin, {
      productId: amoxi.id,
      unitPrice: '125',
      minOrderQuantity: 12,
      onHand: 40,
    });

    const firstOrderId = firstCheckout.orders[0]?.id;
    const secondOrderId = firstCheckout.orders[1]?.id;
    if (firstOrderId === undefined || secondOrderId === undefined) throw new Error('no orders');
    const reordered = await request(server())
      .post(`${cartPath(clinic.id)}/reorder`)
      .set(bearer(clinicOwner))
      .send({ orderId: firstOrderId });
    expect(reordered.status, JSON.stringify(reordered.body)).toBe(200);
    const body = reordered.body as ReorderBody;
    expect(body.added).toEqual([
      expect.objectContaining({
        offerId: storeAmoxi.id,
        productId: amoxi.id,
        quantity: 12,
        replacedOfferId: nileAmoxi.id,
      }),
    ]);
    expect(body.skipped).toEqual([]);
    expect(lineOf(body.cart, storeAmoxi.id)).toMatchObject({ unitPrice: '125.00', quantity: 12 });

    const vitaminOrder = await request(server())
      .post(`${cartPath(clinic.id)}/reorder`)
      .set(bearer(clinicOwner))
      .send({ orderId: secondOrderId });
    expect(vitaminOrder.status).toBe(200);
    expect((vitaminOrder.body as ReorderBody).skipped).toEqual([
      expect.objectContaining({
        code: 'checkout.product_unavailable',
        productId: vitamin.id,
        offerId: storeVitamin.id,
      }),
    ]);
    const elsewhere = await request(server())
      .post(`${cartPath(farm.id)}/reorder`)
      .set(bearer(farmOwner))
      .send({ orderId: firstOrderId });
    expect(elsewhere.status).toBe(404);

    const removed = await request(server())
      .delete(`${cartPath(clinic.id)}/items/${vitaminLine.id}`)
      .set(bearer(clinicOwner));
    expect(removed.status).toBe(200);
    expect((removed.body as CartBody).issues).toEqual([]);
    const gone = await request(server())
      .delete(`${cartPath(clinic.id)}/items/${vitaminLine.id}`)
      .set(bearer(clinicOwner));
    expect(gone.status).toBe(404);
  });

  it('forgets idempotency keys after a day', async () => {
    const saved = await master<{ n: string }>(
      'select count(*)::text as n from checkout.idempotency_keys',
    );
    expect(Number(saved[0]?.n)).toBeGreaterThan(0);
    const early = await app.get(IdempotencyCleanup).deleteExpired(new Date());
    // Every module with keyed operations: checkout's, statement payments, payments' proof uploads,
    // quote acceptances.
    expect(early).toEqual({ checkout: 0, commission: 0, payments: 0, quotes: 0 });
    const later = await app
      .get(IdempotencyCleanup)
      .deleteExpired(new Date(Date.now() + 25 * 60 * 60 * 1000));
    expect(later).toEqual({
      checkout: Number(saved[0]?.n),
      commission: 0,
      payments: 0,
      quotes: 0,
    });
  });
});
