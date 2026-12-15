import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { formatCsv, parseCsv } from '@vet/csv';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/create-app.js';
import { ImageFetches } from '../../src/modules/catalog/application/image-fetches.js';
import { IMAGE_FETCHER } from '../../src/modules/catalog/application/ports.js';
import { HttpImageFetcher } from '../../src/modules/catalog/infrastructure/image-fetcher.js';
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
  parentId: string | null;
  position: number | null;
  version: number;
  translations: Record<string, { name: string; description: string | null; slug: string | null }>;
}

interface ProductBody {
  id: string;
  status: 'draft' | 'published';
  categoryId: string;
  brandId: string | null;
  manufacturerId: string | null;
  barcode: string | null;
  packQuantity: number | null;
  packUnitCode: string | null;
  speciesCodes: string[];
  ingredients: { ingredientId: string; strength: string | null }[];
  translations: Record<string, { name: string; description: string | null; slug: string }>;
  images: { id: string; url: string; position: number }[];
  version: number;
}

interface ImportResult {
  mode: 'apply' | 'validate';
  rows: number;
  created: number;
  updated: number;
  unchanged: number;
  published: number;
  unpublished: number;
  imagesQueued: number;
  warnings: { pointer?: string; code: string; params?: Record<string, unknown>; detail: string }[];
}

interface FetchRow {
  id: string;
  status: string;
  source_url: string;
  storage_key: string | null;
  failure: string | null;
}

/** The PNG signature: enough for a picture, since only the content type is checked. */
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

interface ProblemBody {
  code: string;
  params?: Record<string, unknown>;
  errors?: { pointer?: string; code: string; params?: Record<string, unknown>; detail: string }[];
}

interface OutboxRow {
  event_type: string;
  sequence_number: string;
}

const PRODUCT_HEADER = [
  'id',
  'status',
  'barcode',
  'category',
  'brand',
  'manufacturer',
  'pack_quantity',
  'pack_unit',
  'dispensing_class',
  'storage_class',
  'tax_category',
  'species',
  'ingredients',
  'images',
];

describe('catalog: CSV import and export', () => {
  let database: TestDatabase;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  const password = 'correct horse battery staple';
  const files = new Map<string, Uint8Array>();
  let pictures: Server;
  let picturesUrl: string;
  let buyer: SessionBody;
  let ops: SessionBody;
  let admin: SessionBody;
  let supplements: TermBody;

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

  /** Puts a file in the fake bucket, as the browser would with a signed policy. */
  const upload = (content: string | Uint8Array): string => {
    const key = `catalog-imports/2026/12/${randomUUID()}.csv`;
    files.set(key, typeof content === 'string' ? new TextEncoder().encode(content) : content);
    return key;
  };
  const importFile = (
    who: SessionBody,
    path: string,
    content: string | Uint8Array,
    mode?: 'apply' | 'validate',
    lang = 'ar',
  ) =>
    request(server())
      .post(`/v1/admin/catalog/imports/${path}?lang=${lang}`)
      .set(bearer(who))
      .send({ uploadKey: upload(content), ...(mode === undefined ? {} : { mode }) });
  const importRows = (
    who: SessionBody,
    path: string,
    records: string[][],
    mode?: 'apply' | 'validate',
  ) => importFile(who, path, formatCsv(records), mode);
  const exportFile = (who: SessionBody, path: string, query = '') =>
    request(server()).get(`/v1/admin/catalog/exports/${path}${query}`).set(bearer(who));
  const terms = async (kind: string): Promise<TermBody[]> =>
    (
      (await request(server()).get(`/v1/admin/catalog/terms/${kind}`).set(bearer(ops))).body as {
        terms: TermBody[];
      }
    ).terms;
  const products = async (query = ''): Promise<ProductBody[]> =>
    (
      (await request(server()).get(`/v1/admin/catalog/products${query}`).set(bearer(ops))).body as {
        products: ProductBody[];
      }
    ).products;
  const events = (aggregateId: string) =>
    master<OutboxRow>(
      'select event_type, sequence_number::text from catalog.outbox_events where aggregate_id = $1 order by sequence_number, event_type',
      [aggregateId],
    );
  const named = (list: TermBody[], language: string, name: string): TermBody => {
    const found = list.find((term) => term.translations[language]?.name === name);
    if (found === undefined) throw new Error(`no term named ${name}`);
    return found;
  };
  const rowsOf = (text: string): Record<string, string>[] => {
    const [header, ...records] = parseCsv(text);
    return records.map((record) =>
      Object.fromEntries((header ?? []).map((column, at) => [column, record[at] ?? ''])),
    );
  };

  beforeAll(async () => {
    database = await createTestDatabase();
    process.env.AUTH_TOKEN_SECRET = 'a-test-secret-that-is-long-enough-for-hs256';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(OBJECT_STORAGE)
      .useValue({
        head: (key: string) => {
          const file = files.get(key);
          return Promise.resolve(
            file === undefined
              ? undefined
              : {
                  contentType: key.startsWith('product-images/') ? 'image/jpeg' : 'text/csv',
                  sizeBytes: file.length,
                },
          );
        },
        read: (key: string) => Promise.resolve(files.get(key)),
        write: (key: string, bytes: Uint8Array) => {
          files.set(key, bytes);
          return Promise.resolve();
        },
        delete: () => Promise.resolve(),
        signedDownloadUrl: (key: string) =>
          Promise.resolve({ url: `https://files.test/${key}`, expiresAt: new Date() }),
        createUploadPolicy: () => Promise.reject(new Error('not in this test')),
      })
      .overrideProvider(IMAGE_FETCHER)
      .useValue(new HttpImageFetcher({ allowPrivateAddresses: true }))
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
    // A site with pictures, as a supplier's would be.
    pictures = createServer((incoming, outgoing) => {
      if (incoming.url === '/ok.png') {
        outgoing.writeHead(200, { 'content-type': 'image/png' });
        outgoing.end(Buffer.from(PNG));
      } else {
        outgoing.writeHead(404, { 'content-type': 'text/plain' });
        outgoing.end('not here');
      }
    });
    await new Promise<void>((resolve) => pictures.listen(0, '127.0.0.1', resolve));
    picturesUrl = `http://127.0.0.1:${String((pictures.address() as AddressInfo).port)}`;
    buyer = await signUp('buyer@csv-test.eg');
    ops = await signUp('ops@csv-test.eg', 'ops');
    admin = await signUp('admin@csv-test.eg', 'admin');
    expect(
      (await request(server()).post('/v1/admin/catalog/launch-terms').set(bearer(admin))).status,
    ).toBe(200);
    supplements = named(await terms('categories'), 'en', 'Supplements and vitamins');
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => {
      pictures.close(() => {
        resolve();
      });
    });
    await app.close();
    await database.drop();
  });

  it('imports brands, manufacturers and ingredients from files with one column per language', async () => {
    const brands = [
      ['name_ar', 'name_en', 'slug_en'],
      ['باير', 'Bayer', 'bayer'],
      ['زوتيس', 'Zoetis', ''],
    ];
    const created = await importRows(admin, 'terms/brands', brands);
    expect(created.status, JSON.stringify(created.body)).toBe(200);
    expect(created.body).toEqual({
      mode: 'apply',
      rows: 2,
      created: 2,
      updated: 0,
      unchanged: 0,
      published: 0,
      unpublished: 0,
      imagesQueued: 0,
      warnings: [],
    });
    const list = await terms('brands');
    expect(list).toHaveLength(2);
    const zoetis = named(list, 'en', 'Zoetis');
    expect(zoetis.translations).toEqual({
      ar: { name: 'زوتيس', description: null, slug: 'زوتيس' },
      en: { name: 'Zoetis', description: null, slug: 'zoetis' },
    });
    expect((await events(zoetis.id)).map((row) => row.event_type)).toEqual([
      'catalog.AuditRecorded',
      'catalog.CatalogTermUpdated',
    ]);

    // The same file again: Bayer matches by its slug, Zoetis by its name.
    const again = await importRows(admin, 'terms/brands', brands);
    expect(again.body).toMatchObject({ rows: 2, created: 0, updated: 0, unchanged: 2 });
    expect(await terms('brands')).toHaveLength(2);

    expect(
      (await importRows(admin, 'terms/manufacturers', [['name_en'], ['Bayer AG']])).body,
    ).toMatchObject({ created: 1 });
    expect(
      (
        await importRows(admin, 'terms/active-ingredients', [
          ['name_ar', 'name_en'],
          ['فيتامين هـ', 'Vitamin E'],
          ['إيفرمكتين', 'Ivermectin'],
        ])
      ).body,
    ).toMatchObject({ created: 2 });

    expect((await importRows(ops, 'terms/brands', brands)).status).toBe(403);
    expect((await importRows(buyer, 'terms/brands', brands)).status).toBe(403);
  });

  it('imports categories under a parent named by slug or name, and exports them back with ids', async () => {
    const created = await importRows(admin, 'terms/categories', [
      ['parent', 'position', 'name_ar', 'name_en', 'description_en'],
      ['supplements-and-vitamins', '1', 'فيتامينات', 'Vitamins', 'Vitamins for pets'],
      ['Supplements and vitamins', '2', 'معادن', 'Minerals', ''],
    ]);
    expect(created.status, JSON.stringify(created.body)).toBe(200);
    expect(created.body).toMatchObject({ rows: 2, created: 2 });
    const vitamins = named(await terms('categories'), 'en', 'Vitamins');
    expect(vitamins).toMatchObject({
      parentId: supplements.id,
      position: 1,
      translations: {
        en: { description: 'Vitamins for pets', slug: 'vitamins' },
        ar: { slug: 'فيتامينات' },
      },
    });

    const english = await exportFile(ops, 'terms/categories', '?languages=en&lang=en');
    expect(english.status).toBe(200);
    expect(english.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(english.headers['content-disposition']).toMatch(
      /^attachment; filename="categories-\d{4}-\d{2}-\d{2}\.csv"$/,
    );
    expect(english.text.startsWith('﻿')).toBe(true);
    expect(parseCsv(english.text)[0]).toEqual([
      'id',
      'parent',
      'position',
      'name_en',
      'description_en',
      'slug_en',
    ]);
    const rows = rowsOf(english.text);
    expect(rows).toHaveLength(11);
    expect(rows.find((row) => row.name_en === 'Vitamins')).toEqual({
      id: vitamins.id,
      parent: 'supplements-and-vitamins',
      position: '1',
      name_en: 'Vitamins',
      description_en: 'Vitamins for pets',
      slug_en: 'vitamins',
    });

    // In Arabic, the parent is named by its Arabic slug.
    const arabic = await exportFile(ops, 'terms/categories', '?languages=ar');
    expect(rowsOf(arabic.text).find((row) => row.name_ar === 'فيتامينات')?.parent).toBe(
      'المكملات-الغذائية-والفيتامينات',
    );

    // The exported file, with its ids, imports back as it is.
    const roundTrip = await importFile(admin, 'terms/categories', english.text);
    expect(roundTrip.body).toMatchObject({ rows: 11, created: 0, updated: 0, unchanged: 11 });
    expect((await exportFile(buyer, 'terms/categories')).status).toBe(403);
    expect((await exportFile(ops, 'terms/species')).text).toContain('id,code,name_ar,name_en');
  });

  const productFile = (): string[][] => [
    [...PRODUCT_HEADER, 'name_ar', 'description_ar', 'name_en', 'description_en', 'slug_en'],
    [
      '',
      'published',
      '6221000000013',
      'Vitamins',
      'Bayer',
      'Bayer AG',
      '100',
      'ml',
      '',
      '',
      '',
      'dog; cat',
      'Vitamin E: 200 mg',
      '',
      'فيتامين هـ للكلاب',
      'مكمل غذائي للكلاب والقطط.',
      'Vitamin E for dogs',
      'A supplement for dogs and cats.',
      '',
    ],
    [
      '',
      '',
      '',
      'vitamins',
      'zoetis',
      '',
      '',
      '',
      'prescription',
      'chilled',
      'exempt',
      'Dogs',
      '',
      '',
      'شامبو',
      '',
      'Shampoo',
      '',
      'shampoo',
    ],
  ];

  it('validates a products file without writing, then applies it and publishes complete rows', async () => {
    const dryRun = await importRows(admin, 'products', productFile(), 'validate');
    expect(dryRun.status, JSON.stringify(dryRun.body)).toBe(200);
    expect(dryRun.body as ImportResult).toEqual({
      mode: 'validate',
      rows: 2,
      created: 2,
      updated: 0,
      unchanged: 0,
      published: 1,
      unpublished: 0,
      imagesQueued: 0,
      warnings: [],
    });
    expect(await products()).toEqual([]);

    const applied = await importRows(admin, 'products', productFile());
    expect(applied.status, JSON.stringify(applied.body)).toBe(200);
    expect(applied.body).toMatchObject({ mode: 'apply', rows: 2, created: 2, published: 1 });
    const list = await products();
    expect(list).toHaveLength(2);
    const vitaminE = list.find((product) => product.barcode === '6221000000013');
    const shampoo = list.find((product) => product.translations.en?.slug === 'shampoo');
    const brands = await terms('brands');
    const vitamins = named(await terms('categories'), 'en', 'Vitamins');
    expect(vitaminE).toMatchObject({
      status: 'published',
      categoryId: vitamins.id,
      brandId: named(brands, 'en', 'Bayer').id,
      manufacturerId: named(await terms('manufacturers'), 'en', 'Bayer AG').id,
      packQuantity: 100,
      packUnitCode: 'ml',
      speciesCodes: ['cat', 'dog'],
      ingredients: [
        {
          ingredientId: named(await terms('active-ingredients'), 'en', 'Vitamin E').id,
          strength: '200 mg',
        },
      ],
      translations: {
        ar: { slug: 'فيتامين-ه-للكلاب' },
        en: { name: 'Vitamin E for dogs', slug: 'vitamin-e-for-dogs' },
      },
      version: 2,
    });
    expect(shampoo).toMatchObject({
      status: 'draft',
      brandId: named(brands, 'en', 'Zoetis').id,
      manufacturerId: null,
      speciesCodes: ['dog'],
      ingredients: [],
      version: 1,
    });
    expect(
      (await events(vitaminE?.id ?? '')).map((row) => [row.event_type, row.sequence_number]),
    ).toEqual([
      ['catalog.AuditRecorded', '1'],
      ['catalog.ProductUpdated', '1'],
      ['catalog.AuditRecorded', '2'],
      ['catalog.ProductPublished', '2'],
    ]);
    const live = await request(server()).get('/v1/catalog/products/vitamin-e-for-dogs?lang=en');
    expect(live.status).toBe(200);
    expect(live.body).toMatchObject({ name: 'Vitamin E for dogs', brand: { name: 'Bayer' } });

    // Again: the first row matches by barcode, the second by its slug; nothing changes.
    const again = await importRows(admin, 'products', productFile());
    expect(again.body).toMatchObject({
      rows: 2,
      created: 0,
      updated: 0,
      unchanged: 2,
      published: 0,
    });
    expect(await products()).toHaveLength(2);
  });

  it('exports products in the columns the import takes, and a changed file imports back', async () => {
    const english = await exportFile(ops, 'products', '?languages=en&lang=en');
    expect(english.status).toBe(200);
    expect(english.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(parseCsv(english.text)[0]).toEqual([
      ...PRODUCT_HEADER,
      'name_en',
      'description_en',
      'slug_en',
    ]);
    const rows = rowsOf(english.text);
    expect(rows).toHaveLength(2);
    const vitaminE = rows.find((row) => row.barcode === '6221000000013');
    expect(vitaminE).toMatchObject({
      status: 'published',
      category: 'vitamins',
      brand: 'bayer',
      manufacturer: 'Bayer AG',
      pack_quantity: '100',
      pack_unit: 'ml',
      dispensing_class: 'otc',
      storage_class: 'ambient',
      tax_category: 'standard',
      species: 'cat; dog',
      ingredients: 'Vitamin E: 200 mg',
      name_en: 'Vitamin E for dogs',
      slug_en: 'vitamin-e-for-dogs',
    });
    const arabic = rowsOf((await exportFile(ops, 'products', '?languages=ar,en')).text);
    expect(arabic.find((row) => row.barcode === '6221000000013')).toMatchObject({
      category: 'فيتامينات',
      brand: 'باير',
      ingredients: 'فيتامين هـ: 200 mg',
      name_ar: 'فيتامين هـ للكلاب',
      name_en: 'Vitamin E for dogs',
    });

    // A translator fills in a description and sends the file back.
    const exported = parseCsv(english.text);
    const descriptionAt = (exported[0] ?? []).indexOf('description_en');
    const withDescription = formatCsv(
      exported.map((record) =>
        record.includes('shampoo') ? record.with(descriptionAt, 'A gentle shampoo.') : record,
      ),
    );
    const imported = await importFile(admin, 'products', withDescription);
    expect(imported.status, JSON.stringify(imported.body)).toBe(200);
    expect(imported.body).toMatchObject({ rows: 2, updated: 1, unchanged: 1 });
    expect(
      (await products()).find((product) => product.translations.en?.slug === 'shampoo')
        ?.translations.en?.description,
    ).toBe('A gentle shampoo.');

    const template = await exportFile(ops, 'products', '?template=true&languages=ar');
    expect(parseCsv(template.text)).toEqual([
      [...PRODUCT_HEADER, 'name_ar', 'description_ar', 'slug_ar'],
    ]);
    const missing = await exportFile(ops, 'products', '?missingLanguage=en');
    expect(rowsOf(missing.text)).toEqual([]);
    expect((await exportFile(ops, 'products', '?languages=fr')).body).toMatchObject({
      code: 'catalog.unknown_language',
      params: { language: 'fr' },
    });
    expect((await exportFile(buyer, 'products')).status).toBe(403);
  });

  it('reports every bad cell by row and column, in the request language, and changes nothing', async () => {
    const file = [
      [
        'id',
        'barcode',
        'category',
        'pack_quantity',
        'status',
        'name_ar',
        'name_en',
        'description_en',
      ],
      ['', '12', 'Nope', 'ten', '', 'س', 'X', ''],
      [randomUUID(), '', '', '', '', '', '', ''],
      ['', '', 'Vitamins', '', 'published', 'ج', 'G', ''],
      ['', '', 'Vitamins', '', '', '', '', 'only a description'],
      ['', '', 'Vitamins', '', '', 'منتج جيد', 'Good product', ''],
    ];
    const refused = await importRows(admin, 'products', file);
    expect(refused.status).toBe(422);
    const body = refused.body as ProblemBody;
    expect(body.code).toBe('catalog.import_invalid');
    expect(body.params).toEqual({ count: body.errors?.length });
    expect(body.errors?.map((error) => [error.pointer, error.code])).toEqual([
      ['/rows/2/barcode', 'validation.invalid_format'],
      ['/rows/2/pack_quantity', 'validation.invalid_format'],
      ['/rows/2/category', 'catalog.unknown_reference'],
      ['/rows/3/id', 'common.not_found'],
      ['/rows/4/description_ar', 'validation.required'],
      ['/rows/4/description_en', 'validation.required'],
      ['/rows/4/pack_quantity', 'validation.required'],
      ['/rows/4/pack_unit', 'validation.required'],
      ['/rows/5/name_en', 'validation.required'],
      ['/rows/5', 'catalog.translation_required'],
    ]);
    expect(body.errors?.[2]).toMatchObject({
      params: { field: 'category', value: 'Nope' },
      detail: expect.stringContaining('Nope') as string,
    });
    expect(body.errors?.[4]?.detail).toBe('هذا الحقل مطلوب.');
    expect(await products()).toHaveLength(2);

    const inEnglish = await importRows(admin, 'products', file, 'validate');
    expect(inEnglish.status).toBe(422);
    expect(
      (
        await request(server())
          .post('/v1/admin/catalog/imports/products?lang=en')
          .set(bearer(admin))
          .send({ uploadKey: upload(formatCsv(file)) })
      ).body,
    ).toMatchObject({
      errors: expect.arrayContaining([
        expect.objectContaining({
          pointer: '/rows/4/pack_unit',
          detail: 'This field is required.',
        }),
      ]) as unknown,
    });
  });

  it('refuses a file it cannot read, or whose header this kind of file does not take', async () => {
    const problem = async (path: string, content: string | Uint8Array): Promise<ProblemBody> => {
      const response = await importFile(admin, path, content);
      expect(response.status, JSON.stringify(response.body)).toBe(422);
      return response.body as ProblemBody;
    };
    expect(
      (
        await request(server())
          .post('/v1/admin/catalog/imports/products')
          .set(bearer(admin))
          .send({ uploadKey: `catalog-imports/2026/12/${randomUUID()}.csv` })
      ).body,
    ).toMatchObject({ code: 'catalog.import_upload_missing' });
    expect(
      (
        await request(server())
          .post('/v1/admin/catalog/imports/products')
          .set(bearer(admin))
          .send({ uploadKey: `product-images/2026/12/${randomUUID()}.jpg` })
      ).status,
    ).toBe(422);
    expect(await problem('products', new Uint8Array([0xff, 0xfe, 0x41]))).toMatchObject({
      code: 'catalog.import_unreadable',
    });
    expect(await problem('products', 'name_en\n"open')).toMatchObject({
      code: 'catalog.import_unreadable',
    });
    expect(await problem('products', '')).toMatchObject({ code: 'catalog.import_empty' });
    expect(await problem('products', 'name_en,price\nx,1')).toMatchObject({
      code: 'catalog.import_unknown_column',
      params: { column: 'price' },
    });
    expect(await problem('products', 'name_en,Name EN\nx,y')).toMatchObject({
      code: 'catalog.import_duplicate_column',
      params: { column: 'name_en' },
    });
    expect(await problem('products', 'name_fr\nx')).toMatchObject({
      code: 'catalog.unknown_language',
      params: { language: 'fr' },
    });
    expect(await problem('terms/brands', 'name_en,description_en\nx,y')).toMatchObject({
      code: 'catalog.import_unknown_column',
      params: { column: 'description_en' },
    });
    expect(await problem('terms/species', 'code,parent,name_en\ndog,x,y')).toMatchObject({
      code: 'catalog.import_unknown_column',
      params: { column: 'parent' },
    });
    const tooMany = ['name_en', ...Array.from({ length: 5001 }, (_, at) => `p${String(at)}`)].join(
      '\n',
    );
    expect(await problem('products', tooMany)).toMatchObject({
      code: 'catalog.import_too_large',
      params: { max: 5000 },
    });
  });

  it('takes species and pack units by code and reports a term it cannot tell apart', async () => {
    // Two brands named "Acme", one in each language: a reference by that name or slug is ambiguous.
    expect(
      (
        await importRows(admin, 'terms/brands', [
          ['name_ar', 'name_en'],
          ['Acme', ''],
          ['', 'Acme'],
        ])
      ).body,
    ).toMatchObject({ created: 2 });
    const refused = await importRows(admin, 'products', [
      ['category', 'brand', 'species', 'pack_quantity', 'pack_unit', 'name_en'],
      ['Vitamins', 'Acme', 'DOG; Cats', '2', 'Box', 'Ambiguous'],
    ]);
    expect(refused.status).toBe(422);
    expect((refused.body as ProblemBody).errors).toEqual([
      expect.objectContaining({
        pointer: '/rows/2/brand',
        code: 'catalog.ambiguous_reference',
        params: { field: 'brand', value: 'Acme' },
      }),
    ]);
    const acme = named(await terms('brands'), 'en', 'Acme');
    const accepted = await importRows(admin, 'products', [
      ['category', 'brand', 'species', 'pack_quantity', 'pack_unit', 'name_en'],
      ['Vitamins', acme.id, 'DOG; Cats', '2', 'Box', 'Unambiguous'],
    ]);
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200);
    expect(
      (await products()).find((product) => product.translations.en?.name === 'Unambiguous'),
    ).toMatchObject({
      brandId: acme.id,
      speciesCodes: ['cat', 'dog'],
      packQuantity: 2,
      packUnitCode: 'box',
    });
  });

  it('attaches pictures named by key or link, leaves those on other sites to the worker, and warns of a lookalike name', async () => {
    const vitaminE = (await products()).find((product) => product.barcode === '6221000000013');
    if (vitaminE === undefined) throw new Error('no Vitamin E');
    const uploaded = `product-images/2026/12/${randomUUID()}.jpg`;
    files.set(uploaded, PNG);
    const never = `product-images/2026/12/${randomUUID()}.jpg`;

    // Bad cells first: an address that is not one, and a key nothing was uploaded under.
    const refused = await importRows(admin, 'products', [
      ['id', 'images'],
      [vitaminE.id, 'not an address'],
      [vitaminE.id, never],
    ]);
    expect(refused.status).toBe(422);
    expect(
      (refused.body as ProblemBody).errors?.map((error) => [error.pointer, error.code]),
    ).toEqual([
      ['/rows/2/images', 'validation.invalid_format'],
      ['/rows/3/images', 'catalog.image_upload_missing'],
    ]);

    const applied = await importRows(admin, 'products', [
      ['id', 'images'],
      [
        vitaminE.id,
        [
          uploaded,
          `https://files.test/${uploaded}`,
          `${picturesUrl}/ok.png`,
          `${picturesUrl}/missing.png`,
        ].join('; '),
      ],
    ]);
    expect(applied.status, JSON.stringify(applied.body)).toBe(200);
    expect(applied.body).toMatchObject({ rows: 1, updated: 1, imagesQueued: 2, warnings: [] });
    const withUpload = (await products()).find((product) => product.id === vitaminE.id);
    expect(withUpload?.images.map((image) => image.url)).toEqual([
      `https://files.test/${uploaded}`,
    ]);
    const queued = await master<FetchRow>(
      'select id, status, source_url, storage_key, failure from catalog.image_fetches where product_id = $1 order by position',
      [vitaminE.id],
    );
    expect(queued.map((row) => [row.status, row.source_url])).toEqual([
      ['queued', `${picturesUrl}/ok.png`],
      ['queued', `${picturesUrl}/missing.png`],
    ]);

    // The worker's turn: one picture comes, the other site answers 404.
    const fetches = app.get(ImageFetches);
    const ids = queued.map((row) => row.id);
    expect(await fetches.process(ids)).toEqual({ done: 1, failed: 1, skipped: 0 });
    const finished = await master<FetchRow>(
      'select id, status, source_url, storage_key, failure from catalog.image_fetches where product_id = $1 order by position',
      [vitaminE.id],
    );
    expect(finished.map((row) => [row.status, row.failure])).toEqual([
      ['done', null],
      ['failed', 'http_error'],
    ]);
    const fetched = finished[0]?.storage_key ?? '';
    expect(fetched).toMatch(/^product-images\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.png$/);
    expect(files.get(fetched)).toEqual(PNG);
    const withBoth = (await products()).find((product) => product.id === vitaminE.id);
    expect(withBoth?.images.map((image) => image.url)).toEqual([
      `https://files.test/${uploaded}`,
      `https://files.test/${fetched}`,
    ]);
    expect(await fetches.process(ids)).toEqual({ done: 0, failed: 0, skipped: 2 });

    const log = await request(server())
      .get(`/v1/admin/catalog/image-fetches?productId=${vitaminE.id}`)
      .set(bearer(ops));
    expect(log.status).toBe(200);
    expect(log.body).toMatchObject({
      fetches: [
        {
          status: 'failed',
          failure: 'http_error',
          url: null,
          sourceUrl: `${picturesUrl}/missing.png`,
        },
        { status: 'done', storageKey: fetched, url: `https://files.test/${fetched}` },
      ],
      nextCursor: null,
    });
    expect(
      (await request(server()).get('/v1/admin/catalog/image-fetches').set(bearer(buyer))).status,
    ).toBe(403);

    // The export writes the links, and the file imports back as it is (the brand filter keeps the
    // two "Acme" brands of the earlier scenario, which make a slug ambiguous, out of the file).
    const exported = await exportFile(
      ops,
      'products',
      `?languages=en&brandId=${vitaminE.brandId ?? ''}`,
    );
    const row = rowsOf(exported.text).find((record) => record.id === vitaminE.id);
    expect(row?.images).toBe(`https://files.test/${uploaded}; https://files.test/${fetched}`);
    const roundTrip = await importFile(admin, 'products', exported.text);
    expect(roundTrip.status, JSON.stringify(roundTrip.body)).toBe(200);
    expect(roundTrip.body).toMatchObject({ updated: 0, imagesQueued: 0 });

    // A new product with a name close to an existing one goes through, with a warning that names it.
    const lookalike = await request(server())
      .post('/v1/admin/catalog/imports/products?lang=en')
      .set(bearer(admin))
      .send({
        uploadKey: upload(
          formatCsv([
            ['category', 'name_en'],
            ['Vitamins', 'Vitamin E for dog'],
          ]),
        ),
        mode: 'validate',
      });
    expect(lookalike.status, JSON.stringify(lookalike.body)).toBe(200);
    const result = lookalike.body as ImportResult;
    expect(result).toMatchObject({ mode: 'validate', created: 1 });
    expect(result.warnings).toEqual([
      {
        pointer: '/rows/2/name_en',
        code: 'catalog.possible_duplicate',
        params: {
          productId: vitaminE.id,
          name: 'Vitamin E for dogs',
          score: expect.any(Number) as number,
        },
        detail: expect.stringContaining('Vitamin E for dogs') as string,
      },
    ]);
    expect(result.warnings[0]?.params?.score).toBeGreaterThanOrEqual(0.6);
  });
});
