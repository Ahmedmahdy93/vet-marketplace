import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { UnrecoverableError } from 'bullmq';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/create-app.js';
import { OnSellerChanged } from '../../src/modules/offers/infrastructure/on-seller-changed.js';
import { createTestDatabase, type TestDatabase } from '../database/support.js';

type App = Parameters<typeof request>[0];

interface SessionBody {
  accessToken: string;
  user: { id: string };
}

interface SellerBody {
  id: string;
  status: string;
  version: number;
}

interface TermBody {
  id: string;
  translations: Record<string, { slug: string } | undefined>;
}

interface ProductBody {
  id: string;
  version: number;
  status: string;
}

interface TierBody {
  minQuantity: number;
  unitPrice: string;
}

interface SellerOfferBody {
  id: string;
  productId: string;
  sellerId: string;
  status: string;
  unitPrice: string;
  priceTiers: TierBody[];
  minOrderQuantity: number;
  leadTimeDays: number;
  expiryFrom: string | null;
  expiryTo: string | null;
  note: string | null;
  noteLanguage: string | null;
  stock: {
    onHand: number;
    reserved: number;
    available: number;
    lowStockThreshold: number;
    averageCost: string | null;
  };
  sellerStatus: string | null;
  regionCodes: string[];
  version: number;
}

interface OfferBody {
  id: string;
  seller: { id: string; name: string; isPlatform: boolean; minOrderValue: string };
  unitPrice: string;
  inStock: boolean;
  delivery: { mode: string; fee: string } | null;
}

interface BestOfferBody {
  productId: string;
  offerCount: number;
  best: {
    offerId: string;
    sellerId: string;
    sellerName: string;
    unitPrice: string;
    inStock: boolean;
  } | null;
}

interface OutboxRow {
  event_type: string;
  sequence_number: string;
  payload: Record<string, unknown>;
}

const nileApplication = {
  name: 'Nile Vet Supplies',
  legalName: 'Nile Veterinary Supplies LLC',
  commercialRegisterNumber: '123456',
  taxNumber: '123456789',
  regionCode: 'EG-C',
  city: 'Cairo',
  addressLine: '12 Nile Street, Maadi',
  minOrderValue: '500',
};

const deltaApplication = {
  name: 'Delta Vet Trading',
  legalName: 'Delta Veterinary Trading',
  commercialRegisterNumber: '654321',
  taxNumber: '987654321',
  regionCode: 'EG-ALX',
  city: 'Alexandria',
  addressLine: '5 Corniche Road',
};

describe('offers: listing, ranking by governorate, stock counts and the seller copy', () => {
  let database: TestDatabase;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  const password = 'correct horse battery staple';
  let admin: SessionBody;
  let ops: SessionBody;
  let nileOwner: SessionBody;
  let deltaOwner: SessionBody;
  let buyer: SessionBody;
  let nile: SellerBody;
  let delta: SellerBody;
  let vitaminE: ProductBody;
  let dewormer: ProductBody;
  let draft: ProductBody;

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

  async function sellerNow(id: string): Promise<SellerBody> {
    const response = await request(server()).get(`/v1/admin/sellers/${id}`).set(bearer(admin));
    expect(response.status).toBe(200);
    return response.body as SellerBody;
  }

  async function sellerCommand(id: string, command: string, body: Record<string, unknown> = {}) {
    const current = await sellerNow(id);
    const response = await request(server())
      .post(`/v1/admin/sellers/${id}/${command}`)
      .set(bearer(admin))
      .send({ version: current.version, ...body });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return response.body as SellerBody;
  }

  async function applyAsSeller(
    owner: SessionBody,
    application: Record<string, unknown>,
    zones: Record<string, unknown>[],
  ): Promise<SellerBody> {
    const created = await request(server())
      .post('/v1/sellers')
      .set(bearer(owner))
      .send(application);
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const seller = created.body as SellerBody;
    const withZones = await request(server())
      .put(`/v1/sellers/${seller.id}/delivery-zones`)
      .set(bearer(owner))
      .send({ zones, version: seller.version });
    expect(withZones.status, JSON.stringify(withZones.body)).toBe(200);
    return withZones.body as SellerBody;
  }

  async function publishedProduct(
    categoryId: string,
    name: string,
    publish = true,
  ): Promise<ProductBody> {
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
    const product = created.body as ProductBody;
    if (!publish) return product;
    const live = await request(server())
      .post(`/v1/admin/catalog/products/${product.id}/publish`)
      .set(bearer(admin))
      .send({ version: product.version });
    expect(live.status, JSON.stringify(live.body)).toBe(200);
    return live.body as ProductBody;
  }

  /** Delivers the seller's state events to this module's consumer, as the worker would; returns how many were sent. */
  async function deliverSellerEvents(sellerId: string): Promise<number> {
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
      "select id, event_type, schema_version, aggregate_type, aggregate_id, sequence_number, payload, occurred_at from sellers.outbox_events where aggregate_id = $1 and event_type like 'sellers.Seller%' order by sequence_number",
      [sellerId],
    );
    const handler = app.get(OnSellerChanged);
    for (const row of rows) {
      await handler.handle({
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
    return rows.length;
  }

  const offerEvents = (offerId: string) =>
    master<OutboxRow>(
      'select event_type, sequence_number, payload from offers.outbox_events where aggregate_id = $1 order by sequence_number', // bigint arrives as a string
      [offerId],
    );

  const sellerOffers = (who: SessionBody, sellerId: string, query = '') =>
    request(server()).get(`/v1/sellers/${sellerId}/offers${query}`).set(bearer(who));
  const createOffer = (who: SessionBody, sellerId: string, body: Record<string, unknown>) =>
    request(server()).post(`/v1/sellers/${sellerId}/offers`).set(bearer(who)).send(body);
  const getOffer = (who: SessionBody, sellerId: string, offerId: string) =>
    request(server()).get(`/v1/sellers/${sellerId}/offers/${offerId}`).set(bearer(who));
  const patchOffer = (
    who: SessionBody,
    sellerId: string,
    offerId: string,
    body: Record<string, unknown>,
  ) =>
    request(server())
      .patch(`/v1/sellers/${sellerId}/offers/${offerId}`)
      .set(bearer(who))
      .send(body);
  const command = (
    who: SessionBody,
    sellerId: string,
    offerId: string,
    action: string,
    version: number,
  ) =>
    request(server())
      .post(`/v1/sellers/${sellerId}/offers/${offerId}/${action}`)
      .set(bearer(who))
      .send({ version });
  const countStock = (
    who: SessionBody,
    sellerId: string,
    offerId: string,
    onHand: number,
    seen: number,
  ) =>
    request(server())
      .put(`/v1/sellers/${sellerId}/offers/${offerId}/stock`)
      .set(bearer(who))
      .send({ onHand, seen });
  const publicOffers = (productId: string, regionCode?: string) =>
    request(server()).get(
      `/v1/offers?productId=${productId}${regionCode === undefined ? '' : `&regionCode=${regionCode}`}`,
    );
  const bestOffers = (productIds: string[], regionCode?: string) =>
    request(server()).get(
      `/v1/offers/best?productIds=${productIds.join(',')}${regionCode === undefined ? '' : `&regionCode=${regionCode}`}`,
    );

  const offerDraft = (productId: string): Record<string, unknown> => ({
    productId,
    unitPrice: '120',
    priceTiers: [
      { minQuantity: 50, unitPrice: '100' },
      { minQuantity: 10, unitPrice: '110.5' },
    ],
    minOrderQuantity: 2,
    leadTimeDays: 1,
    expiryFrom: '2027-03-01',
    expiryTo: '2027-09-30',
    note: 'Cold chain kept until handover',
    onHand: 10,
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
    admin = await signUp('admin@offers-test.eg', 'admin');
    ops = await signUp('ops@offers-test.eg', 'ops');
    nileOwner = await signUp('nile@offers-test.eg');
    deltaOwner = await signUp('delta@offers-test.eg');
    buyer = await signUp('buyer@offers-test.eg');

    expect(
      (await request(server()).post('/v1/admin/catalog/launch-terms').set(bearer(admin))).status,
    ).toBe(200);
    const categories = (
      (await request(server()).get('/v1/admin/catalog/terms/categories').set(bearer(admin)))
        .body as { terms: TermBody[] }
    ).terms;
    const supplements = categories.find(
      (category) => category.translations.en?.slug === 'supplements-and-vitamins',
    );
    if (supplements === undefined) throw new Error('no supplements category');
    const vitamins = await request(server())
      .post('/v1/admin/catalog/terms/categories')
      .set(bearer(admin))
      .send({
        parentId: supplements.id,
        translations: { ar: { name: 'فيتامينات' }, en: { name: 'Vitamins' } },
      });
    expect(vitamins.status, JSON.stringify(vitamins.body)).toBe(201);
    const categoryId = (vitamins.body as TermBody).id;
    vitaminE = await publishedProduct(categoryId, 'Vitamin E for dogs');
    dewormer = await publishedProduct(categoryId, 'Broad dewormer');
    draft = await publishedProduct(categoryId, 'Unfinished product', false);

    nile = await applyAsSeller(nileOwner, nileApplication, [
      { regionCode: 'EG-C', mode: 'self', fee: '0' },
      { regionCode: 'EG-ALX', mode: 'courier', fee: '45' },
    ]);
    delta = await applyAsSeller(deltaOwner, deltaApplication, [
      { regionCode: 'EG-ALX', mode: 'courier', fee: '30' },
    ]);
  });

  afterAll(async () => {
    await app.close();
    await database.drop();
  });

  let nileVitaminE: SellerOfferBody;
  let deltaVitaminE: SellerOfferBody;
  let nileDewormer: SellerOfferBody;

  it('lists a product once the seller is approved, and learns where buyers see it from the seller events', async () => {
    const pending = await createOffer(nileOwner, nile.id, offerDraft(vitaminE.id));
    expect(pending.status).toBe(409);
    expect(pending.body).toMatchObject({
      code: 'offers.seller_not_active',
      params: { status: 'pending' },
    });
    expect((await createOffer(buyer, nile.id, offerDraft(vitaminE.id))).status).toBe(404);
    expect((await sellerOffers(buyer, nile.id)).status).toBe(404);

    nile = await sellerCommand(nile.id, 'approve');
    const created = await createOffer(nileOwner, nile.id, offerDraft(vitaminE.id));
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    nileVitaminE = created.body as SellerOfferBody;
    expect(nileVitaminE).toMatchObject({
      productId: vitaminE.id,
      sellerId: nile.id,
      status: 'active',
      unitPrice: '120.00',
      priceTiers: [
        { minQuantity: 10, unitPrice: '110.50' },
        { minQuantity: 50, unitPrice: '100.00' },
      ],
      minOrderQuantity: 2,
      leadTimeDays: 1,
      expiryFrom: '2027-03-01',
      expiryTo: '2027-09-30',
      note: 'Cold chain kept until handover',
      noteLanguage: 'en',
      stock: { onHand: 10, reserved: 0, available: 10, lowStockThreshold: 0, averageCost: null },
      sellerStatus: null, // the seller events have not reached this module yet
      regionCodes: [],
      version: 1,
    });

    // The worker delivers the seller's events; the copy arrives and the offer is republished with its governorates.
    expect(await deliverSellerEvents(nile.id)).toBe(3); // applied, zones, approved
    const seen = await getOffer(nileOwner, nile.id, nileVitaminE.id);
    expect(seen.body).toMatchObject({ sellerStatus: 'active', regionCodes: ['EG-ALX', 'EG-C'] });
    // One OfferChanged at creation, then one per applied seller event that reaches offers.
    const events = await offerEvents(nileVitaminE.id);
    expect(events.map((row) => [row.event_type, row.sequence_number])).toEqual([
      ['offers.OfferChanged', '1'],
      ['offers.OfferChanged', '2'],
      ['offers.OfferChanged', '3'],
      ['offers.OfferChanged', '4'],
    ]);
    expect(events[0]?.payload).toMatchObject({ seller: null, regionCodes: [], sellable: false });
    expect(events[1]?.payload).toMatchObject({ seller: { status: 'pending' }, regionCodes: [] });
    expect(events[2]?.payload).toMatchObject({ seller: { status: 'pending' }, sellable: false });
    expect(events[3]?.payload).toMatchObject({
      offerId: nileVitaminE.id,
      productId: vitaminE.id,
      sellerId: nile.id,
      status: 'active',
      unitPrice: '120.00',
      priceTiers: [
        { minQuantity: 10, unitPrice: '110.50' },
        { minQuantity: 50, unitPrice: '100.00' },
      ],
      available: 10,
      inStock: true,
      seller: { name: 'Nile Vet Supplies', status: 'active', score: 50, minOrderValue: '500.00' },
      regionCodes: ['EG-ALX', 'EG-C'],
      sellable: true,
    });
    expect(JSON.stringify(events)).not.toContain('Nile Veterinary Supplies LLC');
  });

  it('checks prices, tiers, the expiry window and the product', async () => {
    const attempt = (body: Record<string, unknown>) =>
      createOffer(nileOwner, nile.id, { ...offerDraft(dewormer.id), ...body });
    const zero = await attempt({ unitPrice: '0' });
    expect(zero.status).toBe(422);
    expect(zero.body).toMatchObject({
      code: 'offers.invalid_price',
      params: { field: 'unitPrice' },
      errors: [{ pointer: '/unitPrice', code: 'offers.invalid_price' }],
    });
    expect((await attempt({ unitPrice: '12.345' })).status).toBe(422);
    const tierPrice = await attempt({ priceTiers: [{ minQuantity: 10, unitPrice: '0' }] });
    expect(tierPrice.body).toMatchObject({
      code: 'offers.invalid_price',
      params: { field: 'tierPrice' },
      errors: [{ pointer: '/priceTiers/0/unitPrice' }],
    });
    const notCheaper = await attempt({ priceTiers: [{ minQuantity: 10, unitPrice: '120' }] });
    expect(notCheaper.status).toBe(422);
    expect(notCheaper.body).toMatchObject({
      code: 'offers.invalid_price_tiers',
      params: { minQuantity: 10 },
      errors: [{ pointer: '/priceTiers/0/unitPrice' }],
    });
    const twice = await attempt({
      priceTiers: [
        { minQuantity: 10, unitPrice: '110' },
        { minQuantity: 10, unitPrice: '100' },
      ],
    });
    expect(twice.body).toMatchObject({
      code: 'offers.duplicate_price_tier',
      params: { minQuantity: 10 },
    });
    const expiry = await attempt({ expiryFrom: '2027-10-01', expiryTo: '2027-09-30' });
    expect(expiry.status).toBe(422);
    expect(expiry.body).toMatchObject({
      code: 'offers.invalid_expiry',
      errors: [{ pointer: '/expiryTo' }],
    });
    expect((await attempt({ minOrderQuantity: 0 })).body).toMatchObject({
      code: 'common.validation_failed',
    });
    const unknownProduct = await attempt({ productId: randomUUID() });
    expect(unknownProduct.status).toBe(422);
    expect(unknownProduct.body).toMatchObject({
      code: 'offers.product_not_available',
      errors: [{ pointer: '/productId' }],
    });
    expect((await attempt({ productId: draft.id })).body).toMatchObject({
      code: 'offers.product_not_available',
    });
    const again = await createOffer(nileOwner, nile.id, offerDraft(vitaminE.id));
    expect(again.status).toBe(409);
    expect(again.body).toMatchObject({ code: 'offers.offer_already_exists' });
    expect((await sellerOffers(nileOwner, nile.id)).body).toMatchObject({
      offers: [{ id: nileVitaminE.id }],
      nextCursor: null,
    });
  });

  it('ranks the offers buyers see by governorate, stock, price and seller score', async () => {
    delta = await sellerCommand(delta.id, 'approve');
    const scored = await request(server())
      .put(`/v1/admin/sellers/${delta.id}/score`)
      .set(bearer(admin))
      .send({ score: 80, version: delta.version });
    expect(scored.status, JSON.stringify(scored.body)).toBe(200);
    await deliverSellerEvents(delta.id);
    const created = await createOffer(deltaOwner, delta.id, {
      productId: vitaminE.id,
      unitPrice: '120',
      onHand: 5,
      note: 'يُسلَّم في اليوم التالي',
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    deltaVitaminE = created.body as SellerOfferBody;
    expect(deltaVitaminE).toMatchObject({ noteLanguage: 'ar', regionCodes: ['EG-ALX'] });

    // Cairo: only Nile delivers there.
    const cairo = await publicOffers(vitaminE.id, 'EG-C');
    expect(cairo.status).toBe(200);
    expect((cairo.body as { offers: OfferBody[] }).offers).toEqual([
      expect.objectContaining({
        id: nileVitaminE.id,
        seller: {
          id: nile.id,
          name: 'Nile Vet Supplies',
          isPlatform: false,
          minOrderValue: '500.00',
        },
        unitPrice: '120.00',
        inStock: true,
        delivery: { mode: 'self', fee: '0.00' },
      }),
    ]);
    // Alexandria: both at the same price and in stock, so the higher seller score goes first.
    const alexandria = (await publicOffers(vitaminE.id, 'EG-ALX')).body as { offers: OfferBody[] };
    expect(alexandria.offers.map((offer) => [offer.id, offer.delivery?.fee])).toEqual([
      [deltaVitaminE.id, '30.00'],
      [nileVitaminE.id, '45.00'],
    ]);
    // A lower price beats the score.
    const tooLow = await patchOffer(nileOwner, nile.id, nileVitaminE.id, {
      unitPrice: '110', // below the 10-pack tier of 110.50, so the tiers no longer hold
      version: nileVitaminE.version,
    });
    expect(tooLow.status).toBe(422);
    expect(tooLow.body).toMatchObject({
      code: 'offers.invalid_price_tiers',
      params: { minQuantity: 10 },
    });
    const cheaper = await patchOffer(nileOwner, nile.id, nileVitaminE.id, {
      unitPrice: '115',
      version: nileVitaminE.version,
    });
    expect(cheaper.status, JSON.stringify(cheaper.body)).toBe(200);
    nileVitaminE = cheaper.body as SellerOfferBody;
    expect(nileVitaminE).toMatchObject({ unitPrice: '115.00', version: 2 });
    expect(
      ((await publicOffers(vitaminE.id, 'EG-ALX')).body as { offers: OfferBody[] }).offers.map(
        (offer) => offer.id,
      ),
    ).toEqual([nileVitaminE.id, deltaVitaminE.id]);
    // Out of stock goes last, however cheap.
    const soldOut = await countStock(nileOwner, nile.id, nileVitaminE.id, 0, 10);
    expect(soldOut.status, JSON.stringify(soldOut.body)).toBe(200);
    expect(soldOut.body).toMatchObject({ stock: { onHand: 0, available: 0 }, version: 2 });
    const ranked = (await publicOffers(vitaminE.id, 'EG-ALX')).body as { offers: OfferBody[] };
    expect(ranked.offers.map((offer) => [offer.id, offer.inStock])).toEqual([
      [deltaVitaminE.id, true],
      [nileVitaminE.id, false],
    ]);
    // No governorate chosen yet: every active seller's offer, with no delivery shown.
    const anywhere = (await publicOffers(vitaminE.id)).body as { offers: OfferBody[] };
    expect(anywhere.offers.map((offer) => offer.delivery)).toEqual([null, null]);
    const unknownRegion = await publicOffers(vitaminE.id, 'EG-ZZZ');
    expect(unknownRegion.status).toBe(422);
    expect(unknownRegion.body).toMatchObject({ code: 'offers.unknown_region' });
    expect((await publicOffers(vitaminE.id, 'cairo')).body).toMatchObject({
      code: 'common.validation_failed',
    });

    // Best offer per product, for cards: Nile's dewormer offer, then paused.
    const second = await createOffer(nileOwner, nile.id, {
      productId: dewormer.id,
      unitPrice: '80',
      onHand: 3,
    });
    expect(second.status, JSON.stringify(second.body)).toBe(201);
    nileDewormer = second.body as SellerOfferBody;
    const best = await bestOffers([vitaminE.id, dewormer.id, draft.id], 'EG-ALX');
    expect(best.status, JSON.stringify(best.body)).toBe(200);
    expect((best.body as { products: BestOfferBody[] }).products).toEqual([
      {
        productId: vitaminE.id,
        offerCount: 2,
        best: {
          offerId: deltaVitaminE.id,
          sellerId: delta.id,
          sellerName: 'Delta Vet Trading',
          unitPrice: '120.00',
          inStock: true,
        },
      },
      {
        productId: dewormer.id,
        offerCount: 1,
        best: {
          offerId: nileDewormer.id,
          sellerId: nile.id,
          sellerName: 'Nile Vet Supplies',
          unitPrice: '80.00',
          inStock: true,
        },
      },
      { productId: draft.id, offerCount: 0, best: null },
    ]);
    const paused = await command(
      nileOwner,
      nile.id,
      nileDewormer.id,
      'pause',
      nileDewormer.version,
    );
    expect(paused.status, JSON.stringify(paused.body)).toBe(200);
    nileDewormer = paused.body as SellerOfferBody;
    expect(nileDewormer).toMatchObject({ status: 'paused', regionCodes: [], version: 2 });
    expect((await bestOffers([dewormer.id], 'EG-C')).body).toMatchObject({
      products: [{ productId: dewormer.id, offerCount: 0, best: null }],
    });
  });

  it('counts stock only against the count the seller saw, never below what buyers hold, and warns when it runs low', async () => {
    const counted = await countStock(nileOwner, nile.id, nileVitaminE.id, 8, 0);
    expect(counted.status, JSON.stringify(counted.body)).toBe(200);
    expect(counted.body).toMatchObject({ stock: { onHand: 8, available: 8 }, version: 2 });
    const stale = await countStock(nileOwner, nile.id, nileVitaminE.id, 3, 0);
    expect(stale.status).toBe(409);
    expect(stale.body).toMatchObject({ code: 'offers.stock_changed', params: { onHand: 8 } });

    await master('update offers.stock_levels set reserved = 2 where offer_id = $1', [
      nileVitaminE.id,
    ]);
    const belowReserved = await countStock(nileOwner, nile.id, nileVitaminE.id, 1, 8);
    expect(belowReserved.status).toBe(422);
    expect(belowReserved.body).toMatchObject({
      code: 'offers.stock_below_reserved',
      params: { reserved: 2 },
    });

    const threshold = await patchOffer(nileOwner, nile.id, nileVitaminE.id, {
      lowStockThreshold: 3,
      version: 2,
    });
    expect(threshold.status, JSON.stringify(threshold.body)).toBe(200);
    expect(threshold.body).toMatchObject({ stock: { lowStockThreshold: 3 }, version: 3 });
    const before = (await offerEvents(nileVitaminE.id)).length;
    const low = await countStock(nileOwner, nile.id, nileVitaminE.id, 4, 8);
    expect(low.status, JSON.stringify(low.body)).toBe(200);
    expect(low.body).toMatchObject({
      stock: { onHand: 4, reserved: 2, available: 2 },
      version: 3, // a count never moves the version
    });
    const events = await offerEvents(nileVitaminE.id);
    expect(events.slice(before).map((row) => row.event_type)).toEqual([
      'offers.OfferChanged',
      'offers.StockLow',
    ]);
    expect(events.at(-1)?.payload).toEqual({
      offerId: nileVitaminE.id,
      productId: vitaminE.id,
      sellerId: nile.id,
      available: 2,
      threshold: 3,
    });
    // The same count again changes nothing and publishes nothing.
    expect((await countStock(nileOwner, nile.id, nileVitaminE.id, 4, 4)).status).toBe(200);
    expect((await offerEvents(nileVitaminE.id)).length).toBe(events.length);
    expect((await countStock(deltaOwner, nile.id, nileVitaminE.id, 4, 4)).status).toBe(404);
  });

  it("hides a suspended seller's offers until it is reinstated, applying each seller event once", async () => {
    nile = await sellerCommand(nile.id, 'suspend', { reason: 'Unpaid settlement' });
    const delivered = await deliverSellerEvents(nile.id);
    const hidden = (await publicOffers(vitaminE.id, 'EG-ALX')).body as { offers: OfferBody[] };
    expect(hidden.offers.map((offer) => offer.id)).toEqual([deltaVitaminE.id]);
    expect((await getOffer(nileOwner, nile.id, nileVitaminE.id)).body).toMatchObject({
      sellerStatus: 'suspended',
      regionCodes: [],
    });
    const republished = await offerEvents(nileVitaminE.id);
    expect(republished.at(-1)?.payload).toMatchObject({
      seller: { status: 'suspended' },
      regionCodes: [],
      sellable: false,
      unitPrice: '115.00',
    });
    // Delivering every event again, old ones included, changes nothing: the copy applies only higher sequence numbers.
    expect(await deliverSellerEvents(nile.id)).toBe(delivered);
    expect((await offerEvents(nileVitaminE.id)).length).toBe(republished.length);
    // A paused offer is republished too (it is live), a withdrawn one would not be.
    expect((await offerEvents(nileDewormer.id)).at(-1)?.payload).toMatchObject({
      status: 'paused',
      seller: { status: 'suspended' },
    });

    nile = await sellerCommand(nile.id, 'reinstate');
    await deliverSellerEvents(nile.id);
    const back = (await publicOffers(vitaminE.id, 'EG-C')).body as { offers: OfferBody[] };
    expect(back.offers.map((offer) => offer.id)).toEqual([nileVitaminE.id]);

    const malformed = app.get(OnSellerChanged).handle({
      id: randomUUID(),
      type: 'sellers.SellerUpdated',
      schemaVersion: 1,
      aggregateType: 'seller',
      aggregateId: nile.id,
      sequenceNumber: 99,
      payload: { sellerId: nile.id, status: 'banned' },
      actor: null,
      requestContext: null,
      occurredAt: new Date().toISOString(),
    });
    await expect(malformed).rejects.toBeInstanceOf(UnrecoverableError);
  });

  it('pauses, resumes and withdraws an offer, then lets the seller list the product again', async () => {
    const staleResume = await command(nileOwner, nile.id, nileDewormer.id, 'resume', 1);
    expect(staleResume.status).toBe(409);
    expect(staleResume.body).toMatchObject({ code: 'common.version_conflict' });
    const resumed = await command(
      nileOwner,
      nile.id,
      nileDewormer.id,
      'resume',
      nileDewormer.version,
    );
    expect(resumed.status, JSON.stringify(resumed.body)).toBe(200);
    nileDewormer = resumed.body as SellerOfferBody;
    expect(nileDewormer).toMatchObject({ status: 'active', regionCodes: ['EG-ALX', 'EG-C'] });
    const pauseAgain = await command(
      nileOwner,
      nile.id,
      nileDewormer.id,
      'resume',
      nileDewormer.version,
    );
    expect(pauseAgain.status).toBe(409);
    expect(pauseAgain.body).toMatchObject({
      code: 'offers.invalid_status_change',
      params: { command: 'resume', status: 'active' },
    });

    const withdrawn = await command(
      nileOwner,
      nile.id,
      nileDewormer.id,
      'withdraw',
      nileDewormer.version,
    );
    expect(withdrawn.status, JSON.stringify(withdrawn.body)).toBe(200);
    nileDewormer = withdrawn.body as SellerOfferBody;
    expect(nileDewormer.status).toBe('withdrawn');
    expect(
      (
        await patchOffer(nileOwner, nile.id, nileDewormer.id, {
          unitPrice: '70',
          version: nileDewormer.version,
        })
      ).body,
    ).toMatchObject({ code: 'offers.offer_withdrawn' });
    expect((await countStock(nileOwner, nile.id, nileDewormer.id, 1, 3)).body).toMatchObject({
      code: 'offers.offer_withdrawn',
    });
    expect(
      (await command(nileOwner, nile.id, nileDewormer.id, 'resume', nileDewormer.version)).body,
    ).toMatchObject({
      code: 'offers.invalid_status_change',
      params: { command: 'resume', status: 'withdrawn' },
    });
    const relisted = await createOffer(nileOwner, nile.id, {
      productId: dewormer.id,
      unitPrice: '75',
      onHand: 6,
    });
    expect(relisted.status, JSON.stringify(relisted.body)).toBe(201);
    expect((await sellerOffers(nileOwner, nile.id, '?status=withdrawn')).body).toMatchObject({
      offers: [{ id: nileDewormer.id }],
    });
    const firstPage = (await sellerOffers(nileOwner, nile.id, '?limit=2')).body as {
      offers: SellerOfferBody[];
      nextCursor: string | null;
    };
    expect(firstPage.offers).toHaveLength(2);
    expect(firstPage.nextCursor).toBe(firstPage.offers[1]?.id);
    const secondPage = (
      await sellerOffers(nileOwner, nile.id, `?limit=2&cursor=${firstPage.nextCursor ?? ''}`)
    ).body as { offers: SellerOfferBody[]; nextCursor: string | null };
    expect(secondPage.offers).toHaveLength(1);
    expect(secondPage.nextCursor).toBeNull();
    expect(new Set([...firstPage.offers, ...secondPage.offers].map((offer) => offer.id)).size).toBe(
      3,
    );
  });

  it("lets staff read every offer, and admins manage a seller's offers for it", async () => {
    const all = await request(server()).get('/v1/admin/offers').set(bearer(ops));
    expect(all.status).toBe(200);
    expect((all.body as { offers: SellerOfferBody[] }).offers).toHaveLength(4);
    const deltaOnly = await request(server())
      .get(`/v1/admin/offers?sellerId=${delta.id}`)
      .set(bearer(ops));
    expect(
      (deltaOnly.body as { offers: SellerOfferBody[] }).offers.map((offer) => offer.id),
    ).toEqual([deltaVitaminE.id]);
    expect(
      (await request(server()).get(`/v1/admin/offers/${nileVitaminE.id}`).set(bearer(ops))).body,
    ).toMatchObject({ id: nileVitaminE.id, sellerId: nile.id });
    expect((await request(server()).get('/v1/admin/offers').set(bearer(buyer))).status).toBe(403);

    const forDelta = (who: SessionBody, body: Record<string, unknown>) =>
      request(server()).post(`/v1/admin/sellers/${delta.id}/offers`).set(bearer(who)).send(body);
    expect((await forDelta(ops, { productId: dewormer.id, unitPrice: '90' })).status).toBe(403);
    expect((await forDelta(deltaOwner, { productId: dewormer.id, unitPrice: '90' })).status).toBe(
      403,
    );
    const staffCreated = await forDelta(admin, {
      productId: dewormer.id,
      unitPrice: '90',
      onHand: 2,
    });
    expect(staffCreated.status, JSON.stringify(staffCreated.body)).toBe(201);
    const offer = staffCreated.body as SellerOfferBody;
    expect(offer).toMatchObject({ sellerId: delta.id, regionCodes: ['EG-ALX'] });
    const changed = await request(server())
      .patch(`/v1/admin/sellers/${delta.id}/offers/${offer.id}`)
      .set(bearer(admin))
      .send({ leadTimeDays: 2, version: offer.version });
    expect(changed.status, JSON.stringify(changed.body)).toBe(200);
    expect(changed.body).toMatchObject({ leadTimeDays: 2, version: 2 });
    expect((await getOffer(deltaOwner, delta.id, offer.id)).body).toMatchObject({
      leadTimeDays: 2,
    });
    expect(
      ((await sellerOffers(deltaOwner, delta.id)).body as { offers: SellerOfferBody[] }).offers.map(
        (item) => item.productId,
      ),
    ).toEqual(expect.arrayContaining([vitaminE.id, dewormer.id]));
  });
});
