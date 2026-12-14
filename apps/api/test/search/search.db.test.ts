import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import { UnrecoverableError } from 'bullmq';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/create-app.js';
import { OnSellerChanged } from '../../src/modules/offers/infrastructure/on-seller-changed.js';
import { SearchRebuild } from '../../src/modules/search/application/rebuild.js';
import { OnCatalogChanged } from '../../src/modules/search/infrastructure/on-catalog-changed.js';
import { OnOfferChanged } from '../../src/modules/search/infrastructure/on-offer-changed.js';
import type { EventHandler } from '../../src/shared/events/index.js';
import { TransientPublisher } from '../../src/shared/events/index.js';
import { createTestDatabase, type TestDatabase } from '../database/support.js';

type App = Parameters<typeof request>[0];

interface SessionBody {
  accessToken: string;
  user: { id: string };
}

interface TermBody {
  id: string;
  version: number;
  translations: Record<string, { name: string; slug: string | null } | undefined>;
}

interface ProductBody {
  id: string;
  version: number;
  status: string;
}

interface SellerBody {
  id: string;
  version: number;
}

interface OfferBody {
  id: string;
  version: number;
}

interface SearchProduct {
  id: string;
  name: string;
  slug: string;
  language: string;
  category: { id: string; name: string };
  brand: { id: string; name: string } | null;
  pack: { quantity: number; unitCode: string; unitName: string } | null;
  speciesCodes: string[];
  offers: { count: number; fromPrice: string | null; inStock: boolean };
}

interface SearchBody {
  query: string | null;
  language: string;
  sort: string;
  total: number;
  page: number;
  limit: number;
  pageCount: number;
  products: SearchProduct[];
  facets: {
    categories: { id: string; name: string; count: number }[];
    brands: { id: string; name: string; count: number }[];
    species: { code: string; name: string; count: number }[];
  };
}

interface FixtureProduct {
  key: string;
  name: Record<string, string>;
  description: Record<string, string>;
  category: string;
  brand: string;
  manufacturer: string;
  packQuantity: number;
  packUnitCode: string;
  dispensingClass: string;
  storageClass: string;
  barcode: string;
  speciesCodes: string[];
  ingredients: { name: string; strength: string | null }[];
}

interface Fixture {
  brands: Record<string, string>;
  manufacturers: Record<string, string>;
  ingredients: Record<string, string>;
  products: FixtureProduct[];
  pairs: { q: string; expect: string[] }[];
}

interface OutboxEventRow {
  id: string;
  event_type: string;
  schema_version: number;
  aggregate_type: string;
  aggregate_id: string;
  sequence_number: string;
  payload: Record<string, unknown>;
  occurred_at: Date;
}

const CATALOG_EVENTS = [
  'catalog.CatalogTermUpdated',
  'catalog.ProductUpdated',
  'catalog.ProductPublished',
];

describe('search: documents from the catalog and offer events, queries in both languages, filters, facets, the staff lexicon and the rebuild', () => {
  let database: TestDatabase;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  const password = 'correct horse battery staple';
  let fixture: Fixture;
  let admin: SessionBody;
  let ops: SessionBody;
  let nileOwner: SessionBody;
  let deltaOwner: SessionBody;
  let nile: SellerBody;
  let delta: SellerBody;
  const categories = new Map<string, TermBody>();
  const brands = new Map<string, TermBody>();
  const manufacturers = new Map<string, TermBody>();
  const ingredients = new Map<string, TermBody>();
  const products = new Map<string, ProductBody>();
  const keysById = new Map<string, string>();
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

  async function createTerm(
    kind: string,
    names: { en: string; ar: string },
    extra: Record<string, unknown> = {},
  ): Promise<TermBody> {
    const response = await request(server())
      .post(`/v1/admin/catalog/terms/${kind}`)
      .set(bearer(admin))
      .send({ ...extra, translations: { ar: { name: names.ar }, en: { name: names.en } } });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return response.body as TermBody;
  }

  async function createProduct(product: FixtureProduct): Promise<ProductBody> {
    const category = categories.get(product.category);
    const brand = brands.get(product.brand);
    const manufacturer = manufacturers.get(product.manufacturer);
    if (category === undefined || brand === undefined || manufacturer === undefined) {
      throw new Error(`terms missing for ${product.key}`);
    }
    const created = await request(server())
      .post('/v1/admin/catalog/products')
      .set(bearer(admin))
      .send({
        categoryId: category.id,
        brandId: brand.id,
        manufacturerId: manufacturer.id,
        barcode: product.barcode,
        packQuantity: product.packQuantity,
        packUnitCode: product.packUnitCode,
        dispensingClass: product.dispensingClass,
        storageClass: product.storageClass,
        speciesCodes: product.speciesCodes,
        ingredients: product.ingredients.map((ingredient) => {
          const term = ingredients.get(ingredient.name);
          if (term === undefined) throw new Error(`ingredient missing: ${ingredient.name}`);
          return { ingredientId: term.id, strength: ingredient.strength };
        }),
        translations: {
          ar: { name: product.name.ar, description: product.description.ar },
          en: { name: product.name.en, description: product.description.en },
        },
      });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const draft = created.body as ProductBody;
    const published = await request(server())
      .post(`/v1/admin/catalog/products/${draft.id}/publish`)
      .set(bearer(admin))
      .send({ version: draft.version });
    expect(published.status, JSON.stringify(published.body)).toBe(200);
    return published.body as ProductBody;
  }

  async function sellerCommand(id: string, command: string): Promise<SellerBody> {
    const current = await request(server()).get(`/v1/admin/sellers/${id}`).set(bearer(admin));
    expect(current.status).toBe(200);
    const response = await request(server())
      .post(`/v1/admin/sellers/${id}/${command}`)
      .set(bearer(admin))
      .send({ version: (current.body as SellerBody).version });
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

  async function createOffer(
    owner: SessionBody,
    sellerId: string,
    productKey: string,
    unitPrice: string,
    onHand: number,
  ): Promise<OfferBody> {
    const product = products.get(productKey);
    if (product === undefined) throw new Error(`product missing: ${productKey}`);
    const response = await request(server())
      .post(`/v1/sellers/${sellerId}/offers`)
      .set(bearer(owner))
      .send({ productId: product.id, unitPrice, onHand });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return response.body as OfferBody;
  }

  /** Delivers the outbox rows of these types to a handler, as the worker would, each once and in the aggregate's order. */
  async function deliver(
    schema: 'catalog' | 'offers' | 'sellers',
    types: readonly string[],
    handler: EventHandler,
  ): Promise<number> {
    const rows = await master<OutboxEventRow>(
      `select id, event_type, schema_version, aggregate_type, aggregate_id, sequence_number, payload, occurred_at
       from ${schema}.outbox_events where event_type = any($1)
       order by occurred_at, aggregate_id, sequence_number`,
      [types],
    );
    let count = 0;
    for (const row of rows) {
      if (delivered.has(row.id)) continue;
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
      delivered.add(row.id);
      count += 1;
    }
    return count;
  }

  const deliverCatalog = async (): Promise<number> =>
    (await deliver('catalog', ['catalog.CatalogTermUpdated'], app.get(OnCatalogChanged))) +
    (await deliver('catalog', CATALOG_EVENTS, app.get(OnCatalogChanged)));
  const deliverOffers = (): Promise<number> =>
    deliver('offers', ['offers.OfferChanged'], app.get(OnOfferChanged));
  const deliverSellers = (): Promise<number> =>
    deliver(
      'sellers',
      [
        'sellers.SellerUpdated',
        'sellers.SellerApproved',
        'sellers.SellerSuspended',
        'sellers.SellerReinstated',
        'sellers.SellerClosed',
      ],
      app.get(OnSellerChanged),
    );

  const search = (query: Record<string, string | number>) =>
    request(server()).get('/v1/search').query(query);
  const idOf = (key: string): string => {
    const product = products.get(key);
    if (product === undefined) throw new Error(`product missing: ${key}`);
    return product.id;
  };
  const keyOf = (id: string): string => keysById.get(id) ?? id;
  const found = (body: SearchBody, key: string): SearchProduct | undefined =>
    body.products.find((product) => product.id === idOf(key));
  const expectFound = (body: SearchBody, key: string): SearchProduct => {
    const product = found(body, key);
    if (product === undefined)
      throw new Error(`${key} not in ${body.products.map((p) => keyOf(p.id)).join(', ')}`);
    return product;
  };

  beforeAll(async () => {
    fixture = JSON.parse(
      await readFile(new URL('./pairs.json', import.meta.url), 'utf8'),
    ) as Fixture;
    database = await createTestDatabase();
    process.env.AUTH_TOKEN_SECRET = 'a-test-secret-that-is-long-enough-for-hs256';
    // The pairs alone are more requests than the rate limit allows a route in a minute.
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ThrottlerStorage)
      .useValue({
        increment: () =>
          Promise.resolve({
            totalHits: 0,
            timeToExpire: 0,
            isBlocked: false,
            timeToBlockExpire: 0,
          }),
      })
      .compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
    admin = await signUp('admin@search-test.eg', 'admin');
    ops = await signUp('ops@search-test.eg', 'ops');
    nileOwner = await signUp('nile@search-test.eg');
    deltaOwner = await signUp('delta@search-test.eg');

    expect(
      (await request(server()).post('/v1/admin/catalog/launch-terms').set(bearer(admin))).status,
    ).toBe(200);
    const launched = (
      (await request(server()).get('/v1/admin/catalog/terms/categories').set(bearer(admin)))
        .body as { terms: TermBody[] }
    ).terms;
    for (const category of launched) {
      const slug = category.translations.en?.slug;
      if (slug !== undefined && slug !== null) categories.set(slug, category);
    }
    for (const [en, ar] of Object.entries(fixture.brands)) {
      brands.set(en, await createTerm('brands', { en, ar }));
    }
    for (const [en, ar] of Object.entries(fixture.manufacturers)) {
      manufacturers.set(en, await createTerm('manufacturers', { en, ar }));
    }
    for (const [en, ar] of Object.entries(fixture.ingredients)) {
      ingredients.set(en, await createTerm('active-ingredients', { en, ar }));
    }
    for (const product of fixture.products) {
      const created = await createProduct(product);
      products.set(product.key, created);
      keysById.set(created.id, product.key);
    }

    nile = await applyAsSeller(
      nileOwner,
      {
        name: 'Nile Vet Supplies',
        legalName: 'Nile Veterinary Supplies LLC',
        commercialRegisterNumber: '123456',
        taxNumber: '123456789',
        regionCode: 'EG-C',
        city: 'Cairo',
        addressLine: '12 Nile Street, Maadi',
      },
      [
        { regionCode: 'EG-C', mode: 'self', fee: '0' },
        { regionCode: 'EG-ALX', mode: 'courier', fee: '45' },
      ],
    );
    delta = await applyAsSeller(
      deltaOwner,
      {
        name: 'Delta Vet Trading',
        legalName: 'Delta Veterinary Trading',
        commercialRegisterNumber: '654321',
        taxNumber: '987654321',
        regionCode: 'EG-ALX',
        city: 'Alexandria',
        addressLine: '5 Corniche Road',
      },
      [{ regionCode: 'EG-ALX', mode: 'courier', fee: '30' }],
    );
    nile = await sellerCommand(nile.id, 'approve');
    delta = await sellerCommand(delta.id, 'approve');
    await deliverSellers();
    await createOffer(nileOwner, nile.id, 'drontal-plus', '150', 10);
    await createOffer(deltaOwner, delta.id, 'drontal-plus', '140', 10);
    await createOffer(deltaOwner, delta.id, 'synulox', '320', 0);
    await createOffer(nileOwner, nile.id, 'thermometer', '95', 5);
    ivomecOffer = await createOffer(nileOwner, nile.id, 'ivomec', '480', 3);
  });

  afterAll(async () => {
    await app.close();
    await database.drop();
  });

  let ivomecOffer: OfferBody;

  it('builds one document per product and language from the catalog events, and the offer copies from the offer events', async () => {
    const catalogEvents = await deliverCatalog();
    expect(catalogEvents).toBeGreaterThan(fixture.products.length * 2);
    expect(await deliverOffers()).toBe(5);

    const counts = await master<{ documents: string; products: string; offers: string }>(
      'select (select count(*) from search.documents) as documents, (select count(*) from search.products) as products, (select count(*) from search.offers where sellable) as offers',
    );
    expect(counts[0]).toEqual({
      documents: String(fixture.products.length * 2),
      products: String(fixture.products.length),
      offers: '5',
    });
    const [arabic] = await master<{
      brand_name: string;
      manufacturer_name: string;
      category_names: string;
      species_names: string;
      ingredient_names: string;
      pack_text: string;
      barcode: string;
      fuzzy_text: string;
    }>('select * from search.documents where product_id = $1 and language_code = $2', [
      idOf('drontal-plus'),
      'ar',
    ]);
    expect(arabic).toMatchObject({
      brand_name: 'باير',
      manufacturer_name: 'باير لصحة الحيوان',
      category_names: 'العناية بدون وصفة',
      species_names: 'كلاب',
      barcode: fixture.products[0]?.barcode,
    });
    expect(arabic?.ingredient_names).toContain('برازيكوانتيل');
    expect(arabic?.pack_text).toMatch(/^20 /u);
    expect(arabic?.fuzzy_text).toContain('دورنتال بلس اقراص باير');
    const regions = await master<{ region_code: string }>(
      'select region_code from search.offer_regions r join search.offers o on o.offer_id = r.offer_id where o.product_id = $1 order by region_code',
      [idOf('synulox')],
    );
    expect(regions.map((row) => row.region_code)).toEqual(['EG-ALX']);
  });

  it('browses every published product, newest first, with pages', async () => {
    const first = await search({ limit: 5 });
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    const body = first.body as SearchBody;
    expect(body).toMatchObject({
      query: null,
      language: 'ar',
      sort: 'newest',
      total: fixture.products.length,
      page: 1,
      limit: 5,
      pageCount: Math.ceil(fixture.products.length / 5),
    });
    expect(body.products).toHaveLength(5);
    expect(keyOf(body.products[0]?.id ?? '')).toBe('carrier');
    expect(body.products[0]).toMatchObject({
      name: 'حاملة حيوانات أليفة مقاس متوسط',
      language: 'ar',
      category: { name: 'مستلزمات الحيوانات الأليفة' },
      brand: { name: 'بيفار' },
      pack: { quantity: 1, unitCode: 'piece' },
      speciesCodes: ['cat', 'dog', 'rabbit'],
      offers: { count: 0, fromPrice: null, inStock: false },
    });
    const second = (await search({ limit: 5, page: 2 })).body as SearchBody;
    expect(second.products).toHaveLength(5);
    const firstIds = new Set(body.products.map((product) => product.id));
    expect(second.products.every((product) => !firstIds.has(product.id))).toBe(true);
    expect(body.facets.categories.map((facet) => facet.count).reduce((a, b) => a + b, 0)).toBe(
      fixture.products.length,
    );

    const english = (await search({ limit: 1, lang: 'en' })).body as SearchBody;
    expect(english.products[0]).toMatchObject({
      name: 'Pet Carrier Medium',
      language: 'en',
      category: { name: 'Pet accessories' },
    });
  });

  it('answers the search pairs in the top three (at least 90%)', async () => {
    const misses: string[] = [];
    for (const pair of fixture.pairs) {
      const response = await search({ q: pair.q, limit: 3 });
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      const ids = (response.body as SearchBody).products.map((product) => product.id);
      if (!pair.expect.some((key) => ids.includes(idOf(key)))) {
        misses.push(`${pair.q} → ${ids.map(keyOf).join(', ') || 'nothing'}`);
      }
    }
    const rate = 1 - misses.length / fixture.pairs.length;
    console.info(
      `search pairs: ${String(fixture.pairs.length - misses.length)}/${String(fixture.pairs.length)} in the top three${misses.length === 0 ? '' : `; missed:\n  ${misses.join('\n  ')}`}`,
    );
    expect(rate).toBeGreaterThanOrEqual(0.9);
  });

  it('normalises Arabic spellings, drops stop words, applies synonyms and answers in the language asked', async () => {
    const vitamins = (await search({ q: 'عايز الفيتامينات للدواجن' })).body as SearchBody;
    expect(keyOf(vitamins.products[0]?.id ?? '')).toBe('multivitamin');
    expect(vitamins).toMatchObject({ query: 'عايز الفيتامينات للدواجن', sort: 'relevance' });

    const gloves = (await search({ q: 'جوانتي' })).body as SearchBody;
    expect(gloves.products.map((product) => keyOf(product.id))).toEqual(['gloves']);

    const english = (await search({ q: 'دورنتال للقطط', lang: 'en' })).body as SearchBody;
    expect(english.products.map((product) => keyOf(product.id))).toEqual(['drontal-cat']);
    expect(english.products[0]).toMatchObject({
      name: 'Drontal Cat Tablets',
      language: 'en',
      slug: 'drontal-cat-tablets',
    });
    expect(english.facets.brands).toEqual([
      { id: brands.get('Bayer')?.id, name: 'Bayer', slug: 'bayer', count: 1 },
    ]);
    expect(english.facets.species).toEqual([{ code: 'cat', name: 'Cats', count: 1 }]);
  });

  it('matches a barcode exactly, first', async () => {
    const barcode = fixture.products.find((product) => product.key === 'terramycin')?.barcode;
    const body = (await search({ q: barcode ?? '' })).body as SearchBody;
    expect(body.total).toBe(1);
    expect(keyOf(body.products[0]?.id ?? '')).toBe('terramycin');
  });

  it('filters by category with its sub-categories, brand, manufacturer and species, and counts the facets', async () => {
    const care = categories.get('over-the-counter-care');
    if (care === undefined) throw new Error('no care category');
    const inCare = fixture.products.filter(
      (product) => product.category === 'over-the-counter-care',
    );
    const body = (await search({ categoryId: care.id, limit: 48 })).body as SearchBody;
    expect(body.total).toBe(inCare.length);
    expect(body.facets.categories).toEqual([
      { id: care.id, name: 'العناية بدون وصفة', slug: 'العناية-بدون-وصفة', count: inCare.length },
    ]);
    expect(body.facets.brands).toContainEqual({
      id: brands.get('Bayer')?.id,
      name: 'باير',
      slug: 'باير',
      count: inCare.filter((product) => product.brand === 'Bayer').length,
    });
    expect(body.facets.species).toContainEqual({
      code: 'dog',
      name: 'كلاب',
      count: inCare.filter((product) => product.speciesCodes.includes('dog')).length,
    });

    const kruuse = brands.get('Kruuse');
    if (kruuse === undefined) throw new Error('no Kruuse brand');
    const horses = (await search({ brandId: kruuse.id, speciesCode: 'horse', limit: 48 }))
      .body as SearchBody;
    expect(horses.total).toBe(
      fixture.products.filter(
        (product) => product.brand === 'Kruuse' && product.speciesCodes.includes('horse'),
      ).length,
    );
    expect(horses.products.every((product) => product.speciesCodes.includes('horse'))).toBe(true);
    expect(horses.products.every((product) => product.brand?.id === kruuse.id)).toBe(true);

    const virbac = manufacturers.get('Virbac S.A.');
    if (virbac === undefined) throw new Error('no Virbac manufacturer');
    const madeByVirbac = (await search({ manufacturerId: virbac.id, limit: 48 }))
      .body as SearchBody;
    expect(madeByVirbac.total).toBe(
      fixture.products.filter((product) => product.manufacturer === 'Virbac S.A.').length,
    );

    // A sub-category: the parent's filter still finds the product, and the category's name reaches its documents.
    const dewormers = await createTerm(
      'categories',
      { en: 'Dewormers', ar: 'طاردات الديدان' },
      { parentId: care.id },
    );
    const drontal = products.get('drontal-plus');
    if (drontal === undefined) throw new Error('no drontal');
    const moved = await request(server())
      .put(`/v1/admin/catalog/products/${drontal.id}`)
      .set(bearer(admin))
      .send({ version: drontal.version, categoryId: dewormers.id });
    expect(moved.status, JSON.stringify(moved.body)).toBe(200);
    products.set('drontal-plus', moved.body as ProductBody);
    await deliverCatalog();
    const stillInCare = (await search({ categoryId: care.id, limit: 48 })).body as SearchBody;
    expect(stillInCare.total).toBe(inCare.length);
    expect(found(stillInCare, 'drontal-plus')).toBeDefined();
    const onlyDewormers = (await search({ categoryId: dewormers.id })).body as SearchBody;
    expect(onlyDewormers.total).toBe(1);
    expect(onlyDewormers.products[0]).toMatchObject({
      id: drontal.id,
      category: { id: dewormers.id, name: 'طاردات الديدان' },
    });
    const byCategoryName = (await search({ q: 'dewormers', lang: 'en', limit: 3 }))
      .body as SearchBody;
    expect(byCategoryName.products.map((product) => keyOf(product.id))).toContain('drontal-plus');
  });

  it('counts the offers that deliver to the governorate, hides products without one when asked, and bounds the price', async () => {
    const anywhere = (await search({ q: 'drontal' })).body as SearchBody;
    expect(expectFound(anywhere, 'drontal-plus').offers).toEqual({
      count: 2,
      fromPrice: '140.00',
      inStock: true,
    });
    const cairo = (await search({ q: 'drontal', regionCode: 'EG-C' })).body as SearchBody;
    expect(expectFound(cairo, 'drontal-plus').offers).toEqual({
      count: 1,
      fromPrice: '150.00',
      inStock: true,
    });
    const alexandria = (await search({ q: 'drontal', regionCode: 'EG-ALX' })).body as SearchBody;
    expect(expectFound(alexandria, 'drontal-plus').offers).toEqual({
      count: 2,
      fromPrice: '140.00',
      inStock: true,
    });
    const synuloxInCairo = (await search({ q: 'synulox', regionCode: 'EG-C' })).body as SearchBody;
    expect(expectFound(synuloxInCairo, 'synulox').offers).toEqual({
      count: 0,
      fromPrice: null,
      inStock: false,
    });
    const synuloxAnywhere = (await search({ q: 'synulox' })).body as SearchBody;
    expect(expectFound(synuloxAnywhere, 'synulox').offers).toEqual({
      count: 1,
      fromPrice: '320.00',
      inStock: false,
    });

    const available = (
      await search({ regionCode: 'EG-C', availability: 'available', sort: 'price_asc' })
    ).body as SearchBody;
    expect(available.total).toBe(3);
    expect(available.products.map((product) => keyOf(product.id))).toEqual([
      'thermometer',
      'drontal-plus',
      'ivomec',
    ]);
    expect(available.products.map((product) => product.offers.fromPrice)).toEqual([
      '95.00',
      '150.00',
      '480.00',
    ]);
    const descending = (
      await search({ regionCode: 'EG-C', availability: 'available', sort: 'price_desc' })
    ).body as SearchBody;
    expect(descending.products.map((product) => keyOf(product.id))).toEqual([
      'ivomec',
      'drontal-plus',
      'thermometer',
    ]);
    const priced = (
      await search({
        regionCode: 'EG-C',
        availability: 'available',
        minPrice: '100',
        maxPrice: '200',
      })
    ).body as SearchBody;
    expect(priced.products.map((product) => keyOf(product.id))).toEqual(['drontal-plus']);

    const unknown = await search({ q: 'drontal', regionCode: 'EG-XX' });
    expect(unknown.status).toBe(422);
    expect(unknown.body).toMatchObject({ code: 'search.unknown_region' });
  });

  it('records a scrubbed SearchPerformed event, and none for a phone number', async () => {
    const publish = vi.spyOn(app.get(TransientPublisher), 'publish');
    try {
      const body = (await search({ q: ' دورنتال   للقطط ', regionCode: 'EG-C' }))
        .body as SearchBody;
      expect(body.products.map((product) => keyOf(product.id))).toEqual(['drontal-cat']);
      expect(publish).toHaveBeenCalledTimes(1);
      expect(publish.mock.calls[0]?.[0]).toMatchObject({
        type: 'search.SearchPerformed',
        aggregateType: 'search_query',
        actor: null,
        payload: {
          term: 'دورنتال للقطط',
          script: 'arabic',
          language: 'ar',
          regionCode: 'EG-C',
          resultCount: 1,
          page: 1,
          filters: { categoryId: null, availability: 'all' },
        },
      });
      publish.mockClear();
      const phone = (await search({ q: '01012345678' })).body as SearchBody;
      expect(phone.total).toBe(0);
      expect(publish).not.toHaveBeenCalled();
    } finally {
      publish.mockRestore();
    }
  });

  it('lets staff read the stop words and admins replace them, per language', async () => {
    const arabic = await request(server()).get('/v1/admin/search/stop-words/ar').set(bearer(ops));
    expect(arabic.status).toBe(200);
    const words = (arabic.body as { language: string; words: { word: string; stem: string }[] })
      .words;
    expect(words.length).toBeGreaterThan(40);
    expect(words).toContainEqual({ word: 'عايز', stem: 'عايز' });

    const refused = await request(server())
      .put('/v1/admin/search/stop-words/en')
      .set(bearer(ops))
      .send({ words: ['the'] });
    expect(refused.status).toBe(403);
    const unknown = await request(server())
      .put('/v1/admin/search/stop-words/xx')
      .set(bearer(admin))
      .send({ words: ['the'] });
    expect(unknown.status).toBe(422);
    expect(unknown.body).toMatchObject({ code: 'search.unknown_language' });

    const replaced = await request(server())
      .put('/v1/admin/search/stop-words/en')
      .set(bearer(admin))
      .send({ words: ['want', 'need', 'buy', 'please', 'looking', 'the', 'The'] });
    expect(replaced.status, JSON.stringify(replaced.body)).toBe(200);
    expect(replaced.body).toEqual({
      language: 'en',
      words: [
        { word: 'buy', stem: 'buy' },
        { word: 'looking', stem: 'looking' },
        { word: 'need', stem: 'need' },
        { word: 'please', stem: 'please' },
        { word: 'the', stem: 'the' },
        { word: 'want', stem: 'want' },
      ],
    });
    const body = (await search({ q: 'the thermometer', lang: 'en' })).body as SearchBody;
    expect(keyOf(body.products[0]?.id ?? '')).toBe('thermometer');
  });

  it('lets admins add and remove synonym groups, which queries use at once', async () => {
    const before = (await search({ q: 'سونار' })).body as SearchBody;
    expect(found(before, 'ultrasound')).toBeUndefined();

    const created = await request(server())
      .post('/v1/admin/search/synonyms')
      .set(bearer(admin))
      .send({ language: 'ar', words: ['سونار', 'موجات'] });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const group = created.body as { id: string; words: { word: string; stem: string }[] };
    expect(group.words).toEqual([
      { word: 'سونار', stem: 'سونار' },
      { word: 'موجات', stem: 'موج' },
    ]);
    const after = (await search({ q: 'سونار' })).body as SearchBody;
    expect(keyOf(after.products[0]?.id ?? '')).toBe('ultrasound');

    const conflict = await request(server())
      .post('/v1/admin/search/synonyms')
      .set(bearer(admin))
      .send({ language: 'ar', words: ['ايكو', 'سونار'] });
    expect(conflict.status).toBe(409);
    expect(conflict.body).toMatchObject({
      code: 'search.synonym_conflict',
      params: { word: 'سونار' },
    });
    const empty = await request(server())
      .post('/v1/admin/search/synonyms')
      .set(bearer(admin))
      .send({ language: 'ar', words: ['!!!', 'ايكو'] });
    expect(empty.status).toBe(422);
    expect(empty.body).toMatchObject({ code: 'search.invalid_word', params: { word: '!!!' } });
    const same = await request(server())
      .post('/v1/admin/search/synonyms')
      .set(bearer(admin))
      .send({ language: 'ar', words: ['ايكو', 'ايكو '] });
    expect(same.status).toBe(422);
    expect(same.body).toMatchObject({ code: 'search.synonyms_need_two_words' });
    expect(
      (
        await request(server())
          .post('/v1/admin/search/synonyms')
          .set(bearer(ops))
          .send({ language: 'ar', words: ['ايكو', 'سونوجرام'] })
      ).status,
    ).toBe(403);

    const listed = await request(server())
      .get('/v1/admin/search/synonyms?language=ar')
      .set(bearer(ops));
    expect(listed.status).toBe(200);
    const groups = (listed.body as { groups: { id: string }[] }).groups;
    expect(groups.length).toBeGreaterThan(30);
    expect(groups.at(-1)?.id).toBe(group.id);

    expect(
      (await request(server()).delete(`/v1/admin/search/synonyms/${group.id}`).set(bearer(ops)))
        .status,
    ).toBe(403);
    expect(
      (await request(server()).delete(`/v1/admin/search/synonyms/${group.id}`).set(bearer(admin)))
        .status,
    ).toBe(204);
    expect(
      (await request(server()).delete(`/v1/admin/search/synonyms/${group.id}`).set(bearer(admin)))
        .status,
    ).toBe(404);
    const gone = (await search({ q: 'سونار' })).body as SearchBody;
    expect(found(gone, 'ultrasound')).toBeUndefined();

    const audits = await master<{ action: string }>(
      "select payload->>'action' as action from search.outbox_events where event_type = 'search.AuditRecorded' order by occurred_at, sequence_number",
    );
    expect(audits.map((row) => row.action)).toEqual([
      'stop_words.replaced',
      'synonyms.created',
      'synonyms.deleted',
    ]);
  });

  it('keeps the index in step: an unpublished product disappears, a renamed term reaches its products, a withdrawn offer stops counting', async () => {
    const drontalCat = products.get('drontal-cat');
    if (drontalCat === undefined) throw new Error('no drontal cat');
    const unpublished = await request(server())
      .post(`/v1/admin/catalog/products/${drontalCat.id}/unpublish`)
      .set(bearer(admin))
      .send({ version: drontalCat.version });
    expect(unpublished.status, JSON.stringify(unpublished.body)).toBe(200);
    products.set('drontal-cat', unpublished.body as ProductBody);
    await deliverCatalog();
    const drontal = (await search({ q: 'دورنتال' })).body as SearchBody;
    expect(drontal.products.map((product) => keyOf(product.id))).toEqual(['drontal-plus']);
    expect((await search({})).body).toMatchObject({ total: fixture.products.length - 1 });

    const bayer = brands.get('Bayer');
    if (bayer === undefined) throw new Error('no Bayer');
    const renamed = await request(server())
      .put(`/v1/admin/catalog/terms/brands/${bayer.id}`)
      .set(bearer(admin))
      .send({ version: bayer.version, translations: { ar: { name: 'باير الألمانية' } } });
    expect(renamed.status, JSON.stringify(renamed.body)).toBe(200);
    await deliverCatalog();
    const german = (await search({ q: 'الألمانية' })).body as SearchBody;
    expect(german.products.map((product) => keyOf(product.id)).sort()).toEqual([
      'baytril',
      'drontal-plus',
    ]);
    expect(german.products[0]?.brand).toMatchObject({ name: 'باير الألمانية' });

    const current = await request(server())
      .get(`/v1/sellers/${nile.id}/offers/${ivomecOffer.id}`)
      .set(bearer(nileOwner));
    expect(current.status).toBe(200);
    const withdrawn = await request(server())
      .post(`/v1/sellers/${nile.id}/offers/${ivomecOffer.id}/withdraw`)
      .set(bearer(nileOwner))
      .send({ version: (current.body as OfferBody).version });
    expect(withdrawn.status, JSON.stringify(withdrawn.body)).toBe(200);
    expect(await deliverOffers()).toBe(1);
    const ivomec = (await search({ q: 'ivomec', lang: 'en' })).body as SearchBody;
    expect(expectFound(ivomec, 'ivomec').offers).toEqual({
      count: 0,
      fromPrice: null,
      inStock: false,
    });
    const available = (await search({ regionCode: 'EG-C', availability: 'available' }))
      .body as SearchBody;
    expect(available.products.map((product) => keyOf(product.id)).sort()).toEqual([
      'drontal-plus',
      'thermometer',
    ]);
  });

  it('rebuilds the whole index through the modules, and admins queue it as a job', async () => {
    await master('delete from search.documents');
    await master('delete from search.offers');
    expect((await search({ q: 'دورنتال' })).body).toMatchObject({ total: 0 });

    const report = await app.get(SearchRebuild).run();
    expect(report).toMatchObject({
      products: fixture.products.length,
      offers: 5,
      documents: (fixture.products.length - 1) * 2,
    });
    expect(report.terms).toBeGreaterThan(
      Object.keys(fixture.brands).length +
        Object.keys(fixture.manufacturers).length +
        Object.keys(fixture.ingredients).length,
    );
    const drontal = (await search({ q: 'دورنتال', regionCode: 'EG-C' })).body as SearchBody;
    expect(drontal.products.map((product) => keyOf(product.id))).toEqual(['drontal-plus']);
    expect(drontal.products[0]?.offers).toEqual({ count: 1, fromPrice: '150.00', inStock: true });
    const german = (await search({ q: 'الألمانية' })).body as SearchBody;
    expect(german.total).toBe(2);
    const ivomec = (await search({ q: 'ivomec', lang: 'en' })).body as SearchBody;
    expect(expectFound(ivomec, 'ivomec').offers.count).toBe(0);

    expect((await request(server()).post('/v1/admin/search/rebuild').set(bearer(ops))).status).toBe(
      403,
    );
    const queued = await request(server()).post('/v1/admin/search/rebuild').set(bearer(admin));
    expect(queued.status, JSON.stringify(queued.body)).toBe(202);
    expect(queued.body).toEqual({ queued: true });
  });

  it('gives up on an event that is not a product, a term or an offer', async () => {
    const malformed = {
      id: '00000000-0000-7000-8000-000000000001',
      type: 'offers.OfferChanged',
      schemaVersion: 1,
      aggregateType: 'offer',
      aggregateId: '00000000-0000-7000-8000-000000000002',
      sequenceNumber: 1,
      payload: { offerId: 'nope' },
      actor: null,
      requestContext: null,
      occurredAt: new Date().toISOString(),
    };
    await expect(app.get(OnOfferChanged).handle(malformed)).rejects.toBeInstanceOf(
      UnrecoverableError,
    );
    await expect(
      app.get(OnCatalogChanged).handle({ ...malformed, type: 'catalog.ProductUpdated' }),
    ).rejects.toBeInstanceOf(UnrecoverableError);
  });
});
