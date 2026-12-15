import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/create-app.js';
import { OBJECT_STORAGE } from '../../src/shared/storage/object-storage.js';
import { createTestDatabase, type TestDatabase } from '../database/support.js';

type App = Parameters<typeof request>[0];

interface SessionBody {
  accessToken: string;
  user: { id: string };
}

interface TermBody {
  id: string;
  code: string | null;
  translations: Record<string, { slug: string | null }>;
}

interface ProductBody {
  id: string;
  status: 'draft' | 'published';
  categoryId: string;
  brandId: string | null;
  barcode: string | null;
  packQuantity: number | null;
  packUnitCode: string | null;
  speciesCodes: string[];
  ingredients: { ingredientId: string; strength: string | null }[];
  images: { id: string; url: string; position: number }[];
  translations: Record<string, { name: string; description: string | null; slug: string }>;
  missingLanguages: string[];
  publishGaps: string[];
  version: number;
  publishedAt: string | null;
  deletedAt: string | null;
  updatedBy: string | null;
}

interface ProblemBody {
  code: string;
  params?: Record<string, unknown>;
  errors?: { pointer?: string; code: string; detail: string }[];
}

interface PublicProduct {
  id: string;
  name: string;
  slug: string;
  language: string;
  image: string | null;
  category: { id: string; name: string; slug: string };
  brand: { id: string; name: string; slug: string } | null;
  pack: { quantity: number; unitCode: string; unitName: string } | null;
  speciesCodes: string[];
  description?: string | null;
  slugs?: Record<string, string>;
  species?: { code: string; name: string }[];
  ingredients?: { id: string; name: string; strength: string | null }[];
  images?: { id: string; url: string }[];
}

interface OutboxRow {
  event_type: string;
  aggregate_type: string;
  sequence_number: string;
  payload: Record<string, unknown>;
}

describe('catalog: products', () => {
  let database: TestDatabase;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  const password = 'correct horse battery staple';
  const deletedObjects: string[] = [];
  const missingObjects = new Set<string>();
  let buyer: SessionBody;
  let ops: SessionBody;
  let admin: SessionBody;
  let supplements: TermBody;
  let vitamins: TermBody;
  let care: TermBody;
  let brand: TermBody;
  let maker: TermBody;
  let vitaminE: TermBody;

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

  async function term(kind: string, body: Record<string, unknown>): Promise<TermBody> {
    const response = await request(server())
      .post(`/v1/admin/catalog/terms/${kind}`)
      .set(bearer(admin))
      .send(body);
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return response.body as TermBody;
  }

  const create = (who: SessionBody, body: Record<string, unknown>) =>
    request(server()).post('/v1/admin/catalog/products').set(bearer(who)).send(body);
  const update = (who: SessionBody, id: string, body: Record<string, unknown>) =>
    request(server()).put(`/v1/admin/catalog/products/${id}`).set(bearer(who)).send(body);
  const act = (who: SessionBody, id: string, action: string, body: Record<string, unknown>) =>
    request(server())
      .post(`/v1/admin/catalog/products/${id}/${action}`)
      .set(bearer(who))
      .send(body);
  const list = (who: SessionBody, query = '') =>
    request(server()).get(`/v1/admin/catalog/products${query}`).set(bearer(who));
  const publicList = (query = '') => request(server()).get(`/v1/catalog/products${query}`);
  const publicGet = (slug: string, lang = 'ar') =>
    request(server()).get(`/v1/catalog/products/${encodeURIComponent(slug)}?lang=${lang}`);
  const events = (aggregateId: string) =>
    master<OutboxRow>(
      'select event_type, aggregate_type, sequence_number::text, payload from catalog.outbox_events where aggregate_id = $1 order by sequence_number, event_type',
      [aggregateId],
    );
  const imageKey = (): string => `product-images/2026/12/${randomUUID()}.jpg`;

  const draft = (): Record<string, unknown> => ({
    categoryId: vitamins.id,
    brandId: brand.id,
    manufacturerId: maker.id,
    barcode: '6221000000013',
    packQuantity: 100,
    packUnitCode: 'ml',
    speciesCodes: ['dog', 'cat'],
    ingredients: [{ ingredientId: vitaminE.id, strength: '200 mg' }],
    translations: {
      ar: { name: 'فيتامين هـ للكلاب', description: 'مكمل غذائي للكلاب والقطط.' },
      en: { name: 'Vitamin E for dogs', description: 'A supplement for dogs and cats.' },
    },
  });

  beforeAll(async () => {
    database = await createTestDatabase();
    process.env.AUTH_TOKEN_SECRET = 'a-test-secret-that-is-long-enough-for-hs256';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(OBJECT_STORAGE)
      .useValue({
        head: (key: string) =>
          Promise.resolve(
            missingObjects.has(key) ? undefined : { contentType: 'image/jpeg', sizeBytes: 2048 },
          ),
        delete: (key: string) => {
          deletedObjects.push(key);
          return Promise.resolve();
        },
        signedDownloadUrl: (key: string) =>
          Promise.resolve({
            url: `https://files.test/${key}?signed`,
            expiresAt: new Date(Date.now() + 300_000),
          }),
        createUploadPolicy: () => Promise.reject(new Error('not in this test')),
      })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
    buyer = await signUp('buyer@products-test.eg');
    ops = await signUp('ops@products-test.eg', 'ops');
    admin = await signUp('admin@products-test.eg', 'admin');
    expect(
      (await request(server()).post('/v1/admin/catalog/launch-terms').set(bearer(admin))).status,
    ).toBe(200);
    const categories = (
      (await request(server()).get('/v1/admin/catalog/terms/categories').set(bearer(admin)))
        .body as { terms: TermBody[] }
    ).terms;
    const bySlug = (slug: string): TermBody => {
      const found = categories.find((category) => category.translations.en?.slug === slug);
      if (found === undefined) throw new Error(`no category ${slug}`);
      return found;
    };
    supplements = bySlug('supplements-and-vitamins');
    care = bySlug('over-the-counter-care');
    vitamins = await term('categories', {
      parentId: supplements.id,
      translations: { ar: { name: 'فيتامينات' }, en: { name: 'Vitamins' } },
    });
    brand = await term('brands', { translations: { ar: { name: 'باير' }, en: { name: 'Bayer' } } });
    maker = await term('manufacturers', { translations: { en: { name: 'Bayer AG' } } });
    vitaminE = await term('active-ingredients', {
      translations: { ar: { name: 'فيتامين هـ' }, en: { name: 'Vitamin E' } },
    });
  });

  afterAll(async () => {
    await app.close();
    await database.drop();
  });

  let product: ProductBody;

  it('lets an admin create a draft with its lists and a slug per language', async () => {
    const response = await create(admin, draft());
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    product = response.body as ProductBody;
    expect(product).toMatchObject({
      status: 'draft',
      categoryId: vitamins.id,
      brandId: brand.id,
      barcode: '6221000000013',
      packQuantity: 100,
      packUnitCode: 'ml',
      speciesCodes: ['cat', 'dog'],
      ingredients: [{ ingredientId: vitaminE.id, strength: '200 mg' }],
      images: [],
      translations: {
        ar: { name: 'فيتامين هـ للكلاب', slug: 'فيتامين-ه-للكلاب' },
        en: { name: 'Vitamin E for dogs', slug: 'vitamin-e-for-dogs' },
      },
      missingLanguages: [],
      publishGaps: [],
      version: 1,
      publishedAt: null,
      deletedAt: null,
      updatedBy: admin.user.id,
    });
    const published = await events(product.id);
    expect(published.map((row) => [row.event_type, row.sequence_number])).toEqual([
      ['catalog.AuditRecorded', '1'],
      ['catalog.ProductUpdated', '1'],
    ]);
    expect(published[1]).toMatchObject({
      aggregate_type: 'product',
      payload: {
        productId: product.id,
        status: 'draft',
        deleted: false,
        speciesCodes: ['cat', 'dog'],
        translations: { en: { name: 'Vitamin E for dogs', slug: 'vitamin-e-for-dogs' } },
      },
    });
    expect(published[0]?.payload).toMatchObject({
      action: 'product.created',
      entityType: 'catalog.product',
      changedFields: expect.arrayContaining(['categoryId', 'translations.ar.name']) as string[],
    });
  });

  it('refuses buyers and ops on writes, lets ops read, and hides drafts from buyers', async () => {
    expect((await create(buyer, draft())).status).toBe(403);
    expect((await create(ops, draft())).status).toBe(403);
    expect((await list(buyer)).status).toBe(403);
    const seen = await list(ops);
    expect(seen.status).toBe(200);
    expect((seen.body as { products: ProductBody[] }).products.map((row) => row.id)).toEqual([
      product.id,
    ]);
    expect((await publicGet('vitamin-e-for-dogs', 'en')).status).toBe(404);
    expect((await publicList()).body).toEqual({ products: [], nextCursor: null });
  });

  it('checks every reference, the pack size and the barcode', async () => {
    const unknownCategory = await create(admin, { ...draft(), categoryId: randomUUID() });
    expect(unknownCategory.status).toBe(422);
    expect(unknownCategory.body).toMatchObject({
      code: 'catalog.unknown_reference',
      params: { field: 'categoryId' },
      errors: [{ pointer: '/categoryId', code: 'catalog.unknown_reference' }],
    });
    const unknownSpecies = await create(admin, { ...draft(), speciesCodes: ['dog', 'dragon'] });
    expect(unknownSpecies.status).toBe(422);
    expect((unknownSpecies.body as ProblemBody).errors?.[0]?.pointer).toBe('/speciesCodes/1');
    const unknownTax = await create(admin, { ...draft(), taxCategory: 'luxury' });
    expect(unknownTax.body).toMatchObject({ params: { field: 'taxCategory', value: 'luxury' } });

    const halfPack = await create(admin, { ...draft(), packUnitCode: null });
    expect(halfPack.status).toBe(422);
    expect(halfPack.body).toMatchObject({
      code: 'common.validation_failed',
      errors: [{ pointer: '/packUnitCode', code: 'validation.required' }],
    });
    expect((await create(admin, { ...draft(), barcode: '12' })).status).toBe(422);
    expect((await create(admin, { ...draft(), translations: {} })).status).toBe(422);
    const unknownLanguage = await create(admin, {
      ...draft(),
      translations: { fr: { name: 'Vitamine' } },
    });
    expect(unknownLanguage.body).toMatchObject({ code: 'catalog.unknown_language' });

    const sameBarcode = await create(admin, {
      ...draft(),
      translations: { en: { name: 'Another' } },
    });
    expect(sameBarcode.status).toBe(409);
    expect(sameBarcode.body).toMatchObject({
      code: 'catalog.barcode_taken',
      params: { barcode: '6221000000013' },
    });
  });

  let arabicOnly: ProductBody;

  it('publishes only a complete product and keeps a live one complete', async () => {
    const created = await create(admin, {
      categoryId: care.id,
      translations: { ar: { name: 'شامبو ضد البراغيث' } },
    });
    expect(created.status).toBe(201);
    arabicOnly = created.body as ProductBody;
    expect(arabicOnly.missingLanguages).toEqual(['en']);
    expect(arabicOnly.publishGaps).toEqual([
      '/translations/ar/description',
      '/translations/en/name',
      '/translations/en/description',
      '/packQuantity',
      '/packUnitCode',
    ]);
    const refused = await act(admin, arabicOnly.id, 'publish', { version: 1 });
    expect(refused.status).toBe(422);
    expect(refused.body).toMatchObject({
      code: 'catalog.publish_incomplete',
      params: { count: 5 },
      errors: [
        { pointer: '/translations/ar/description', code: 'validation.required' },
        { pointer: '/translations/en/name' },
        { pointer: '/translations/en/description' },
        { pointer: '/packQuantity' },
        { pointer: '/packUnitCode' },
      ],
    });
    expect((refused.body as ProblemBody).errors?.[0]?.detail).toBe('هذا الحقل مطلوب.');

    const live = await act(admin, product.id, 'publish', { version: 1 });
    expect(live.status, JSON.stringify(live.body)).toBe(200);
    expect(live.body).toMatchObject({ status: 'published', version: 2 });
    expect((live.body as ProductBody).publishedAt).toEqual(expect.any(String));
    expect((await events(product.id)).map((row) => row.event_type)).toEqual([
      'catalog.AuditRecorded',
      'catalog.ProductUpdated',
      'catalog.AuditRecorded',
      'catalog.ProductPublished',
    ]);
    expect((await act(admin, product.id, 'publish', { version: 2 })).body).toMatchObject({
      code: 'catalog.already_published',
    });
    expect((await act(admin, product.id, 'publish', { version: 1 })).status).toBe(409);

    const stripped = await update(admin, product.id, {
      version: 2,
      translations: { en: { name: 'Vitamin E for dogs', description: null } },
    });
    expect(stripped.status).toBe(422);
    expect(stripped.body).toMatchObject({
      code: 'catalog.publish_incomplete',
      errors: [{ pointer: '/translations/en/description' }],
    });
    expect(
      ((await list(ops, `?q=vitamin`)).body as { products: ProductBody[] }).products[0]
        ?.translations.en?.description,
    ).toBe('A supplement for dogs and cats.');
  });

  it('serves buyers a published product by its slug in each language, with term names', async () => {
    const english = await publicGet('vitamin-e-for-dogs', 'en');
    expect(english.status).toBe(200);
    expect(english.headers['content-language']).toBe('en');
    expect(english.body).toMatchObject({
      id: product.id,
      name: 'Vitamin E for dogs',
      slug: 'vitamin-e-for-dogs',
      language: 'en',
      description: 'A supplement for dogs and cats.',
      slugs: { ar: 'فيتامين-ه-للكلاب', en: 'vitamin-e-for-dogs' },
      image: null,
      category: { id: vitamins.id, name: 'Vitamins', slug: 'vitamins' },
      brand: { id: brand.id, name: 'Bayer', slug: 'bayer' },
      manufacturer: { id: maker.id, name: 'Bayer AG' },
      barcode: '6221000000013',
      pack: { quantity: 100, unitCode: 'ml', unitName: 'ml' },
      species: [
        { code: 'cat', name: 'Cats' },
        { code: 'dog', name: 'Dogs' },
      ],
      ingredients: [{ id: vitaminE.id, name: 'Vitamin E', strength: '200 mg' }],
      images: [],
    });
    const arabic = await publicGet('فيتامين-ه-للكلاب');
    expect(arabic.status).toBe(200);
    expect(arabic.body).toMatchObject({
      name: 'فيتامين هـ للكلاب',
      language: 'ar',
      category: { name: 'فيتامينات' },
      species: [{ name: 'قطط' }, { name: 'كلاب' }],
    });
    expect((await publicGet('vitamin-e-for-dogs', 'ar')).status).toBe(404);
    expect((await publicGet('nope', 'en')).status).toBe(404);

    const page = await publicList('?lang=en');
    expect(page.body).toMatchObject({
      products: [{ id: product.id, name: 'Vitamin E for dogs', speciesCodes: ['cat', 'dog'] }],
      nextCursor: null,
    });
    const byIds = await publicList(`?ids=${product.id},${randomUUID()}&lang=en`);
    expect(byIds.body).toMatchObject({ products: [{ id: product.id }], nextCursor: null });
    expect((await publicList(`?ids=${randomUUID()}`)).body).toEqual({
      products: [],
      nextCursor: null,
    });
    expect((await publicList('?ids=nope')).status).toBe(422);
    const topLevel = await publicList(`?categoryId=${supplements.id}`);
    expect((topLevel.body as { products: PublicProduct[] }).products).toHaveLength(1);
    expect((await publicList(`?categoryId=${care.id}`)).body).toEqual({
      products: [],
      nextCursor: null,
    });
    expect(
      ((await publicList(`?brandId=${brand.id}&speciesCode=cat`)).body as { products: unknown[] })
        .products,
    ).toHaveLength(1);
    expect(
      ((await publicList('?speciesCode=horse')).body as { products: unknown[] }).products,
    ).toHaveLength(0);
  });

  it('keeps the slug on a rename, moves it on request, and still finds the old one', async () => {
    const renamed = await update(admin, product.id, {
      version: 2,
      translations: { en: { name: 'Vitamin E drops for dogs' } },
    });
    expect(renamed.status).toBe(200);
    expect(renamed.body).toMatchObject({
      version: 3,
      translations: { en: { name: 'Vitamin E drops for dogs', slug: 'vitamin-e-for-dogs' } },
    });
    const moved = await update(admin, product.id, {
      version: 3,
      translations: { en: { name: 'Vitamin E drops for dogs', slug: 'vitamin-e-drops' } },
    });
    expect(moved.status).toBe(200);
    expect((moved.body as ProductBody).translations.en?.slug).toBe('vitamin-e-drops');

    const old = await publicGet('vitamin-e-for-dogs', 'en');
    expect(old.status).toBe(200);
    expect(old.body).toMatchObject({ slug: 'vitamin-e-drops', slugs: { en: 'vitamin-e-drops' } });

    const taken = await create(admin, {
      categoryId: care.id,
      translations: { en: { name: 'Other', slug: 'vitamin-e-for-dogs' } },
    });
    expect(taken.status).toBe(409);
    expect(taken.body).toMatchObject({ code: 'catalog.slug_taken' });

    const same = await update(admin, product.id, {
      version: 4,
      speciesCodes: ['dog', 'cat'],
      translations: { en: { name: 'Vitamin E drops for dogs' } },
    });
    expect(same.status).toBe(200);
    expect((same.body as ProductBody).version).toBe(4);
    expect((await update(admin, product.id, { version: 3, barcode: null })).status).toBe(409);
  });

  it('attaches, orders and removes images through the uploads bucket', async () => {
    const missingKey = imageKey();
    missingObjects.add(missingKey);
    const missing = await act(admin, product.id, 'images', { uploadKey: missingKey });
    expect(missing.status).toBe(422);
    expect(missing.body).toMatchObject({ code: 'catalog.image_upload_missing' });
    expect(
      (await act(admin, product.id, 'images', { uploadKey: 'claim-photos/2026/12/x.jpg' })).status,
    ).toBe(422);

    const keys = [imageKey(), imageKey()];
    const first = await act(admin, product.id, 'images', { uploadKey: keys[0] });
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    const second = await act(admin, product.id, 'images', { uploadKey: keys[1] });
    expect(second.status).toBe(200);
    const withImages = second.body as ProductBody;
    expect(withImages.version).toBe(6);
    expect(withImages.images.map((image) => [image.position, image.url])).toEqual([
      [0, `https://files.test/${keys[0] ?? ''}?signed`],
      [1, `https://files.test/${keys[1] ?? ''}?signed`],
    ]);
    const again = await act(admin, product.id, 'images', { uploadKey: keys[0] });
    expect(again.status).toBe(409);
    expect(again.body).toMatchObject({ code: 'catalog.image_already_attached' });

    const reversed = [...withImages.images].reverse().map((image) => image.id);
    const reordered = await request(server())
      .put(`/v1/admin/catalog/products/${product.id}/images`)
      .set(bearer(admin))
      .send({ imageIds: reversed });
    expect(reordered.status).toBe(200);
    expect((reordered.body as ProductBody).images.map((image) => image.id)).toEqual(reversed);
    const partial = await request(server())
      .put(`/v1/admin/catalog/products/${product.id}/images`)
      .set(bearer(admin))
      .send({ imageIds: [reversed[0]] });
    expect(partial.status).toBe(422);
    expect(partial.body).toMatchObject({
      code: 'common.validation_failed',
      errors: [{ pointer: '/imageIds', code: 'validation.invalid_value' }],
    });

    const page = (await publicGet('vitamin-e-drops', 'en')).body as PublicProduct;
    expect(page.image).toBe(`https://files.test/${keys[1] ?? ''}?signed`);
    expect(page.images).toHaveLength(2);

    const removed = await request(server())
      .delete(`/v1/admin/catalog/products/${product.id}/images/${reversed[0] ?? ''}`)
      .set(bearer(admin));
    expect(removed.status).toBe(200);
    expect((removed.body as ProductBody).images.map((image) => image.position)).toEqual([0]);
    expect(deletedObjects).toEqual([keys[1]]);
    expect(
      (
        await request(server())
          .delete(`/v1/admin/catalog/products/${product.id}/images/${randomUUID()}`)
          .set(bearer(admin))
      ).status,
    ).toBe(404);

    for (let n = 0; n < 7; n += 1) {
      expect((await act(admin, product.id, 'images', { uploadKey: imageKey() })).status).toBe(200);
    }
    const tooMany = await act(admin, product.id, 'images', { uploadKey: imageKey() });
    expect(tooMany.status).toBe(422);
    expect(tooMany.body).toMatchObject({ code: 'catalog.too_many_images', params: { max: 8 } });
  });

  it('filters the editor list and pages it', async () => {
    const draftsOnly = (await list(ops, '?status=draft')).body as { products: ProductBody[] };
    expect(draftsOnly.products.map((row) => row.id)).toEqual([arabicOnly.id]);
    const missingEnglish = (await list(ops, '?missingLanguage=en')).body as {
      products: ProductBody[];
    };
    expect(missingEnglish.products.map((row) => row.id)).toEqual([arabicOnly.id]);
    expect(
      ((await list(ops, '?q=6221000000013')).body as { products: ProductBody[] }).products.map(
        (row) => row.id,
      ),
    ).toEqual([product.id]);
    expect(
      ((await list(ops, '?q=%D8%B4%D8%A7%D9%85%D8%A8%D9%88')).body as { products: ProductBody[] })
        .products[0]?.id,
    ).toBe(arabicOnly.id);
    expect(
      ((await list(ops, `?categoryId=${care.id}`)).body as { products: ProductBody[] }).products,
    ).toHaveLength(1);
    // Other screens name the products they point at (an offer names its product) by id.
    expect(
      (
        (await list(ops, `?ids=${product.id},${arabicOnly.id}`)).body as {
          products: ProductBody[];
        }
      ).products
        .map((row) => row.id)
        .sort(),
    ).toEqual([product.id, arabicOnly.id].sort());
    expect((await list(ops, '?ids=nope')).status).toBe(422);

    const firstPage = (await list(ops, '?limit=1')).body as {
      products: ProductBody[];
      nextCursor: string | null;
    };
    expect(firstPage.products.map((row) => row.id)).toEqual([arabicOnly.id]);
    expect(firstPage.nextCursor).toBe(arabicOnly.id);
    const secondPage = (await list(ops, `?limit=1&cursor=${firstPage.nextCursor ?? ''}`)).body as {
      products: ProductBody[];
      nextCursor: string | null;
    };
    expect(secondPage).toMatchObject({ products: [{ id: product.id }], nextCursor: null });
  });

  it('unpublishes, deletes, and keeps terms that products point at', async () => {
    const inUse = await request(server())
      .delete(`/v1/admin/catalog/terms/categories/${vitamins.id}`)
      .set(bearer(admin));
    expect(inUse.status).toBe(409);
    expect(inUse.body).toMatchObject({ code: 'catalog.term_in_use' });
    const catTerm = (
      (await request(server()).get('/v1/admin/catalog/terms/species').set(bearer(admin))).body as {
        terms: TermBody[];
      }
    ).terms.find((row) => row.code === 'cat');
    expect(
      (
        await request(server())
          .delete(`/v1/admin/catalog/terms/species/${catTerm?.id ?? ''}`)
          .set(bearer(admin))
      ).body,
    ).toMatchObject({ code: 'catalog.term_in_use' });

    const current = (
      await request(server()).get(`/v1/admin/catalog/products/${product.id}`).set(bearer(ops))
    ).body as ProductBody;
    expect(
      (await act(admin, product.id, 'unpublish', { version: current.version })).body,
    ).toMatchObject({
      status: 'draft',
    });
    expect((await publicGet('vitamin-e-drops', 'en')).status).toBe(404);
    expect(
      (await act(admin, product.id, 'unpublish', { version: current.version + 1 })).body,
    ).toMatchObject({ code: 'catalog.not_published' });

    const gone = await request(server())
      .delete(`/v1/admin/catalog/products/${arabicOnly.id}`)
      .set(bearer(admin));
    expect(gone.status).toBe(200);
    expect((gone.body as ProductBody).deletedAt).toEqual(expect.any(String));
    expect((await update(admin, arabicOnly.id, { version: 2, barcode: null })).body).toMatchObject({
      code: 'catalog.product_deleted',
    });
    expect(
      ((await list(ops)).body as { products: ProductBody[] }).products.map((row) => row.id),
    ).toEqual([product.id]);
    expect(
      ((await list(ops, '?includeDeleted=true')).body as { products: ProductBody[] }).products,
    ).toHaveLength(2);
    expect((await events(arabicOnly.id)).at(-1)?.payload).toMatchObject({ deleted: true });
    expect(
      (
        await request(server())
          .delete(`/v1/admin/catalog/terms/categories/${care.id}`)
          .set(bearer(admin))
      ).status,
    ).toBe(200);
  });
});
