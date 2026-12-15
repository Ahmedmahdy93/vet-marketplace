import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { Money } from '@vet/money';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/create-app.js';
import { OnSellerApproved } from '../../src/modules/commission/infrastructure/on-seller-approved.js';
import { OrderPlacement, type PlacedOrder } from '../../src/modules/orders/index.js';
import { createTestDatabase, type TestDatabase } from '../database/support.js';

type App = Parameters<typeof request>[0];

interface SessionBody {
  accessToken: string;
  user: { id: string };
}

interface SellerBody {
  id: string;
  version: number;
}

interface TermBody {
  id: string;
}

interface ProductBody {
  id: string;
  version: number;
}

interface OfferBody {
  id: string;
}

interface OrganizationBody {
  id: string;
}

interface AddressBody {
  id: string;
}

interface PeriodBody {
  id: string;
}

interface TermsBody {
  agreements: PeriodBody[];
  promoPeriods: PeriodBody[];
}

interface TotalsBody {
  linesTotal: string;
  totalDue: string;
  commissionTotal?: string;
  lineCount: number;
}

interface SummaryBody {
  id: string;
  number: string;
  status: string;
  sellerId: string;
  totals: TotalsBody;
}

interface PageBody {
  items: SummaryBody[];
  nextCursor: string | null;
}

interface LineBody {
  productName: string;
  language: string;
  commissionPercent?: string;
  commissionSourceKind?: string;
  lineTotal: string;
}

interface OrderBody extends SummaryBody {
  shipTo: { contactName: string; regionCode: string };
  sellerTaxNumber: string | null;
  buyerTaxNumber: string | null;
  lines: LineBody[];
  statusChanges: { fromStatus: string | null; toStatus: string; actorKind: string }[];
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

describe('orders: the snapshot an order freezes, its number, and who reads it', () => {
  let database: TestDatabase;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  const password = 'correct horse battery staple';
  let admin: SessionBody;
  let clinicOwner: SessionBody;
  let clinicMember: SessionBody;
  let nileOwner: SessionBody;
  let stranger: SessionBody;
  let store: SellerBody;
  let nile: SellerBody;
  let antibiotics: TermBody;
  let amoxi: ProductBody;
  let vitamin: ProductBody;
  let nileAmoxi: OfferBody;
  let storeVitamin: OfferBody;
  let clinic: OrganizationBody;
  let clinicAddress: AddressBody;
  let otherClinic: OrganizationBody;
  let nileAgreementId: string;
  let placement: OrderPlacement;
  const firstCheckout = randomUUID();
  let nileOrder: PlacedOrder;
  let storeOrder: PlacedOrder;
  let laterOrder: PlacedOrder;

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

  async function approve(id: string): Promise<SellerBody> {
    const current = await request(server()).get(`/v1/admin/sellers/${id}`).set(bearer(admin));
    expect(current.status).toBe(200);
    const response = await request(server())
      .post(`/v1/admin/sellers/${id}/approve`)
      .set(bearer(admin))
      .send({ version: (current.body as SellerBody).version });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return response.body as SellerBody;
  }

  /** Hands the seller's approval event to Commission's consumer, as the worker would, so the seller has terms. */
  async function deliverApproval(sellerId: string): Promise<void> {
    const rows = await master<{
      id: string;
      event_type: string;
      schema_version: number;
      aggregate_type: string;
      aggregate_id: string;
      sequence_number: string;
      payload: Record<string, unknown>;
      occurred_at: Date;
    }>(
      "select id, event_type, schema_version, aggregate_type, aggregate_id, sequence_number, payload, occurred_at from sellers.outbox_events where aggregate_id = $1 and event_type = 'sellers.SellerApproved'",
      [sellerId],
    );
    const row = rows[0];
    if (row === undefined) throw new Error(`seller ${sellerId} has no approval event`);
    await app.get(OnSellerApproved).handle({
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
    });
  }

  async function category(name: string, parentId: string | null): Promise<TermBody> {
    const response = await request(server())
      .post('/v1/admin/catalog/terms/categories')
      .set(bearer(admin))
      .send({
        ...(parentId === null ? {} : { parentId }),
        translations: { ar: { name: `${name} بالعربية` }, en: { name } },
      });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return response.body as TermBody;
  }

  async function publishedProduct(
    categoryId: string,
    name: string,
    extra: Record<string, unknown> = {},
  ): Promise<ProductBody> {
    const created = await request(server())
      .post('/v1/admin/catalog/products')
      .set(bearer(admin))
      .send({
        categoryId,
        packQuantity: 100,
        packUnitCode: 'ml',
        ...extra,
        translations: {
          ar: { name: `${name} بالعربية`, description: 'وصف المنتج.' },
          en: { name, description: `${name}, described.` },
        },
      });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const product = created.body as ProductBody;
    const live = await request(server())
      .post(`/v1/admin/catalog/products/${product.id}/publish`)
      .set(bearer(admin))
      .send({ version: product.version });
    expect(live.status, JSON.stringify(live.body)).toBe(200);
    return live.body as ProductBody;
  }

  async function organization(
    owner: SessionBody,
    body: Record<string, unknown>,
  ): Promise<OrganizationBody> {
    const response = await request(server())
      .post('/v1/organizations')
      .set(bearer(owner))
      .send(body);
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return response.body as OrganizationBody;
  }

  const placeNile = (checkoutId: string, quantity: number): Promise<PlacedOrder> =>
    placement.place({
      checkoutId,
      organizationId: clinic.id,
      addressId: clinicAddress.id,
      sellerId: nile.id,
      paymentMethod: 'cod',
      deliveryFee: Money.of('45'),
      placedBy: clinicOwner.user.id,
      lines: [
        {
          offerId: nileAmoxi.id,
          productId: amoxi.id,
          quantity,
          listUnitPrice: Money.of('120'),
          unitPrice: quantity >= 10 ? Money.of('110') : Money.of('120'),
          tierMinQuantity: quantity >= 10 ? 10 : null,
          unitCost: null,
          leadTimeDays: 2,
        },
      ],
    });

  const buyerList = (who: SessionBody, organizationId: string, query = '') =>
    request(server()).get(`/v1/organizations/${organizationId}/orders${query}`).set(bearer(who));
  const buyerOrder = (who: SessionBody, organizationId: string, orderId: string, query = '') =>
    request(server())
      .get(`/v1/organizations/${organizationId}/orders/${orderId}${query}`)
      .set(bearer(who));
  const sellerList = (who: SessionBody, sellerId: string, query = '') =>
    request(server()).get(`/v1/sellers/${sellerId}/orders${query}`).set(bearer(who));
  const sellerOrder = (who: SessionBody, sellerId: string, orderId: string, query = '') =>
    request(server()).get(`/v1/sellers/${sellerId}/orders/${orderId}${query}`).set(bearer(who));

  beforeAll(async () => {
    database = await createTestDatabase();
    process.env.AUTH_TOKEN_SECRET = 'a-test-secret-that-is-long-enough-for-hs256';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
    placement = app.get(OrderPlacement);
    admin = await signUp('admin@orders-test.eg', 'admin');
    clinicOwner = await signUp('clinic@orders-test.eg');
    clinicMember = await signUp('vet@orders-test.eg');
    nileOwner = await signUp('nile@orders-test.eg');
    stranger = await signUp('stranger@orders-test.eg');

    const rate = await request(server())
      .post('/v1/admin/tax-rates')
      .set(bearer(admin))
      .send({ taxCategory: 'standard', vatPercent: '14', startsAt: '2026-01-01' });
    expect(rate.status, JSON.stringify(rate.body)).toBe(201);

    expect(
      (await request(server()).post('/v1/admin/catalog/launch-terms').set(bearer(admin))).status,
    ).toBe(200);
    const medicines = await category('Medicines', null);
    antibiotics = await category('Antibiotics', medicines.id);
    amoxi = await publishedProduct(antibiotics.id, 'Amoxicillin', { barcode: '6221001234567' });
    vitamin = await publishedProduct(medicines.id, 'Vitamin E');

    const createdStore = await request(server())
      .post('/v1/admin/sellers')
      .set(bearer(admin))
      .send(storeApplication);
    expect(createdStore.status, JSON.stringify(createdStore.body)).toBe(201);
    store = await approve((createdStore.body as SellerBody).id);
    await deliverApproval(store.id);

    const applied = await request(server())
      .post('/v1/sellers')
      .set(bearer(nileOwner))
      .send(nileApplication);
    expect(applied.status, JSON.stringify(applied.body)).toBe(201);
    nile = await approve((applied.body as SellerBody).id);
    await deliverApproval(nile.id);

    // Nile's approval opened a 0% promo and the default agreement; end the promo and agree 7.5%.
    const terms = await request(server())
      .get(`/v1/admin/sellers/${nile.id}/commission`)
      .set(bearer(admin));
    expect(terms.status).toBe(200);
    const promo = (terms.body as TermsBody).promoPeriods[0];
    if (promo === undefined) throw new Error('approval opened no promo period');
    const ended = await request(server())
      .post(`/v1/admin/sellers/${nile.id}/commission/promo-periods/${promo.id}/end`)
      .set(bearer(admin));
    expect(ended.status, JSON.stringify(ended.body)).toBe(200);
    const agreed = await request(server())
      .post(`/v1/admin/sellers/${nile.id}/commission/agreements`)
      .set(bearer(admin))
      .send({ commissionPercent: '7.50', reason: 'Launch terms' });
    expect(agreed.status, JSON.stringify(agreed.body)).toBe(201);
    nileAgreementId = (agreed.body as PeriodBody).id;

    const nileOffer = await request(server())
      .post(`/v1/sellers/${nile.id}/offers`)
      .set(bearer(nileOwner))
      .send({
        productId: amoxi.id,
        unitPrice: '120',
        priceTiers: [{ minQuantity: 10, unitPrice: '110' }],
        onHand: 50,
      });
    expect(nileOffer.status, JSON.stringify(nileOffer.body)).toBe(201);
    nileAmoxi = nileOffer.body as OfferBody;
    const storeOffer = await request(server())
      .post(`/v1/admin/sellers/${store.id}/offers`)
      .set(bearer(admin))
      .send({ productId: vitamin.id, unitPrice: '50', onHand: 5 });
    expect(storeOffer.status, JSON.stringify(storeOffer.body)).toBe(201);
    storeVitamin = storeOffer.body as OfferBody;

    clinic = await organization(clinicOwner, {
      name: 'عيادة الأمل',
      buyerType: 'clinic',
      taxNumber: '987654321',
    });
    await master(
      "insert into organizations.members (organization_id, user_id, role) values ($1, $2, 'member')",
      [clinic.id, clinicMember.user.id],
    );
    const address = await request(server())
      .post(`/v1/organizations/${clinic.id}/addresses`)
      .set(bearer(clinicOwner))
      .send({
        regionCode: 'EG-ALX',
        city: 'الإسكندرية',
        addressLine: '5 شارع فؤاد',
        contactName: 'د. منى',
        phone: '01012345678',
      });
    expect(address.status, JSON.stringify(address.body)).toBe(201);
    clinicAddress = address.body as AddressBody;
    otherClinic = await organization(stranger, { name: 'عيادة أخرى', buyerType: 'clinic' });
  });

  afterAll(async () => {
    await app.close();
    await database.drop();
  });

  it("places a seller's order and freezes the prices, the names, the VAT and the commission", async () => {
    nileOrder = await placeNile(firstCheckout, 10);
    const { order, lines, totals } = nileOrder;
    expect(order).toMatchObject({
      number: '1001-1',
      checkoutId: firstCheckout,
      checkoutPosition: 1,
      organizationId: clinic.id,
      organizationName: 'عيادة الأمل',
      sellerId: nile.id,
      sellerName: 'Nile Vet Supplies',
      sellerIsPlatform: false,
      status: 'placed',
      paymentMethod: 'cod',
      shipTo: {
        regionCode: 'EG-ALX',
        city: 'الإسكندرية',
        addressLine: '5 شارع فؤاد',
        contactName: 'د. منى',
        phone: '+201012345678',
      },
      sellerTaxNumber: '123456789',
      buyerTaxNumber: '987654321',
      placedBy: clinicOwner.user.id,
      version: 1,
    });
    expect(order.deliveryFee.toJSON()).toBe('45.00');
    expect(order.roundingAmount.toJSON()).toBe('0.00');

    expect(lines).toHaveLength(1);
    const line = lines[0];
    if (line === undefined) throw new Error('no line');
    expect(line).toMatchObject({
      position: 1,
      offerId: nileAmoxi.id,
      productId: amoxi.id,
      categoryId: antibiotics.id,
      itemCode: '6221001234567',
      packQuantity: 100,
      packUnit: 'ml',
      quantity: 10,
      tierMinQuantity: 10,
      taxCategory: 'standard',
      vatAmount: null,
      commissionSource: { kind: 'agreement', id: nileAgreementId },
      unitCost: null,
      leadTimeDays: 2,
    });
    expect(line.listUnitPrice.toJSON()).toBe('120.00');
    expect(line.unitPrice.toJSON()).toBe('110.00');
    expect(line.lineTotal.toJSON()).toBe('1100.00');
    expect(line.vatPercent?.toJSON()).toBe('14.00');
    expect(line.commissionPercent.toJSON()).toBe('7.50');
    expect(line.commissionAmount.toJSON()).toBe('82.50');
    expect(line.names).toEqual([
      { languageCode: 'ar', name: 'Amoxicillin بالعربية' },
      { languageCode: 'en', name: 'Amoxicillin' },
    ]);

    expect(totals.linesTotal.toJSON()).toBe('1100.00');
    expect(totals.totalDue.toJSON()).toBe('1145.00');
    expect(totals.commissionTotal.toJSON()).toBe('82.50');
    expect(totals.lineCount).toBe(1);

    const [view] = await master<{
      total_due: string;
      lines_total: string;
      commission_total: string;
    }>(
      'select total_due, lines_total, commission_total from orders.order_totals where order_id = $1::uuid',
      [order.id],
    );
    expect(view).toBeDefined();
    expect(Money.of(view?.total_due ?? '0').eq(totals.totalDue)).toBe(true);
    expect(Money.of(view?.commission_total ?? '0').eq(totals.commissionTotal)).toBe(true);

    const changes = await master<{
      from_status: string | null;
      to_status: string;
      actor_kind: string;
      changed_by: string;
    }>(
      'select from_status, to_status, actor_kind, changed_by from orders.status_changes where order_id = $1::uuid',
      [order.id],
    );
    expect(changes).toEqual([
      {
        from_status: null,
        to_status: 'placed',
        actor_kind: 'buyer',
        changed_by: clinicOwner.user.id,
      },
    ]);

    const events = await master<{
      event_type: string;
      sequence_number: string;
      payload: Record<string, unknown>;
    }>(
      'select event_type, sequence_number, payload from orders.outbox_events where aggregate_id = $1::uuid order by sequence_number',
      [order.id],
    );
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ event_type: 'orders.OrderPlaced', sequence_number: '1' });
    expect(events[0]?.payload).toMatchObject({
      orderId: order.id,
      number: '1001-1',
      sellerId: nile.id,
      sellerName: 'Nile Vet Supplies',
      paymentMethod: 'cod',
      shipToRegionCode: 'EG-ALX',
      totalDue: '1145.00',
      commissionTotal: '82.50',
      lines: [
        { orderLineId: line.id, quantity: 10, lineTotal: '1100.00', commissionAmount: '82.50' },
      ],
    });
    const text = JSON.stringify(events[0]?.payload);
    expect(text).not.toContain('منى');
    expect(text).not.toContain('فؤاد');
    expect(text).not.toContain('987654321');
    expect(text).not.toContain('عيادة الأمل');
  });

  it("numbers the same checkout's next seller -2 and copies the platform store's own-stock cost", async () => {
    storeOrder = await placement.place({
      checkoutId: firstCheckout,
      organizationId: clinic.id,
      addressId: clinicAddress.id,
      sellerId: store.id,
      paymentMethod: 'instapay',
      deliveryFee: Money.zero(),
      placedBy: clinicOwner.user.id,
      lines: [
        {
          offerId: storeVitamin.id,
          productId: vitamin.id,
          quantity: 2,
          listUnitPrice: Money.of('50'),
          unitPrice: Money.of('50'),
          tierMinQuantity: null,
          unitCost: Money.of('30'),
          leadTimeDays: 2,
        },
      ],
    });
    expect(storeOrder.order).toMatchObject({
      number: '1001-2',
      checkoutPosition: 2,
      sellerId: store.id,
      sellerIsPlatform: true,
      paymentMethod: 'instapay',
      sellerTaxNumber: '111222333',
    });
    const line = storeOrder.lines[0];
    expect(line?.itemCode).toBeNull();
    expect(line?.unitCost?.toJSON()).toBe('30.00');
    expect(line?.commissionPercent.toJSON()).toBe('0.00');
    expect(line?.commissionAmount.toJSON()).toBe('0.00');
    expect(line?.commissionSource.kind).toBe('agreement');
    expect(storeOrder.totals.totalDue.toJSON()).toBe('100.00');

    laterOrder = await placeNile(randomUUID(), 3);
    expect(laterOrder.order.number).toBe('1002-1');
    expect(laterOrder.lines[0]?.unitPrice.toJSON()).toBe('120.00');
    expect(laterOrder.lines[0]?.tierMinQuantity).toBeNull();
    expect(laterOrder.totals.totalDue.toJSON()).toBe('405.00');
  });

  it('refuses what it cannot freeze', async () => {
    const base = {
      checkoutId: randomUUID(),
      organizationId: clinic.id,
      addressId: clinicAddress.id,
      sellerId: nile.id,
      paymentMethod: 'cod' as const,
      deliveryFee: Money.of('45'),
      placedBy: clinicOwner.user.id,
    };
    const line = {
      offerId: nileAmoxi.id,
      productId: amoxi.id,
      quantity: 1,
      listUnitPrice: Money.of('120'),
      unitPrice: Money.of('120'),
      tierMinQuantity: null,
      unitCost: null,
      leadTimeDays: 2,
    };
    await expect(placement.place({ ...base, lines: [] })).rejects.toMatchObject({
      code: 'orders.empty_order',
    });
    await expect(placement.place({ ...base, lines: [line, line] })).rejects.toMatchObject({
      code: 'orders.duplicate_offer',
      errors: [{ pointer: '/lines/1/offerId', code: 'orders.duplicate_offer' }],
    });
    await expect(
      placement.place({ ...base, addressId: randomUUID(), lines: [line] }),
    ).rejects.toMatchObject({ code: 'orders.unknown_address' });
    await expect(
      placement.place({ ...base, organizationId: randomUUID(), lines: [line] }),
    ).rejects.toMatchObject({ code: 'orders.unknown_organization' });
    await expect(
      placement.place({ ...base, sellerId: randomUUID(), lines: [line] }),
    ).rejects.toMatchObject({ code: 'orders.unknown_seller' });
    await expect(
      placement.place({ ...base, lines: [{ ...line, productId: randomUUID() }] }),
    ).rejects.toMatchObject({
      code: 'orders.unknown_product',
      errors: [{ pointer: '/lines/0/productId', code: 'orders.unknown_product' }],
    });
    const count = await master<{ count: string }>('select count(*) as count from orders.orders');
    expect(count[0]?.count).toBe('3');
  });

  it("lets the organization's members read its orders, newest first, without the commission", async () => {
    const list = await buyerList(clinicMember, clinic.id);
    expect(list.status, JSON.stringify(list.body)).toBe(200);
    const page = list.body as PageBody;
    expect(page.items.map((item) => item.number)).toEqual(['1002-1', '1001-2', '1001-1']);
    expect(page.nextCursor).toBeNull();
    expect(page.items[0]?.totals).toEqual({
      linesTotal: '360.00',
      vatTotal: '0.00',
      deliveryFee: '45.00',
      roundingAmount: '0.00',
      totalDue: '405.00',
      lineCount: 1,
    });

    const paged = await buyerList(clinicMember, clinic.id, '?limit=2');
    expect((paged.body as PageBody).items).toHaveLength(2);
    expect((paged.body as PageBody).nextCursor).toBe(storeOrder.order.id);
    const rest = await buyerList(clinicMember, clinic.id, `?limit=2&cursor=${storeOrder.order.id}`);
    expect((rest.body as PageBody).items.map((item) => item.number)).toEqual(['1001-1']);
    expect((rest.body as PageBody).nextCursor).toBeNull();

    const filtered = await buyerList(clinicMember, clinic.id, '?status=cancelled');
    expect((filtered.body as PageBody).items).toEqual([]);

    const detail = await buyerOrder(clinicOwner, clinic.id, nileOrder.order.id);
    expect(detail.status, JSON.stringify(detail.body)).toBe(200);
    const body = detail.body as OrderBody;
    expect(body).toMatchObject({
      number: '1001-1',
      sellerTaxNumber: '123456789',
      buyerTaxNumber: '987654321',
      shipTo: { contactName: 'د. منى', regionCode: 'EG-ALX' },
      statusChanges: [{ fromStatus: null, toStatus: 'placed', actorKind: 'buyer' }],
    });
    expect(body.lines[0]).toMatchObject({
      productName: 'Amoxicillin بالعربية',
      language: 'ar',
      lineTotal: '1100.00',
    });
    expect(body.lines[0]).not.toHaveProperty('commissionPercent');
    expect(body.totals).not.toHaveProperty('commissionTotal');

    const english = await buyerOrder(clinicOwner, clinic.id, nileOrder.order.id, '?lang=en');
    expect((english.body as OrderBody).lines[0]?.productName).toBe('Amoxicillin');

    expect((await buyerList(stranger, clinic.id)).status).toBe(404);
    expect((await buyerOrder(stranger, otherClinic.id, nileOrder.order.id)).status).toBe(404);
    expect((await buyerOrder(clinicOwner, clinic.id, randomUUID())).status).toBe(404);
  });

  it("lets the seller's team read the store's orders with the commission on each line", async () => {
    const list = await sellerList(nileOwner, nile.id);
    expect(list.status, JSON.stringify(list.body)).toBe(200);
    const page = list.body as PageBody;
    expect(page.items.map((item) => item.number)).toEqual(['1002-1', '1001-1']);
    expect(page.items.every((item) => item.sellerId === nile.id)).toBe(true);
    expect(page.items[1]?.totals.commissionTotal).toBe('82.50');

    const detail = await sellerOrder(nileOwner, nile.id, nileOrder.order.id, '?lang=en');
    expect(detail.status, JSON.stringify(detail.body)).toBe(200);
    const body = detail.body as OrderBody;
    expect(body.lines[0]).toMatchObject({
      productName: 'Amoxicillin',
      language: 'en',
      commissionPercent: '7.50',
      commissionSourceKind: 'agreement',
    });
    expect(body.buyerTaxNumber).toBe('987654321');

    expect((await sellerList(stranger, nile.id)).status).toBe(404);
    expect((await sellerOrder(nileOwner, nile.id, storeOrder.order.id)).status).toBe(404);
    expect((await sellerList(clinicOwner, store.id)).status).toBe(404);
  });
});
