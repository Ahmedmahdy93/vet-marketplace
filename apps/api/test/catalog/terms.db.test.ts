import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/create-app.js';
import { createTestDatabase, type TestDatabase } from '../database/support.js';

type App = Parameters<typeof request>[0];

interface SessionBody {
  accessToken: string;
  user: { id: string };
}

interface TermBody {
  kind: string;
  id: string;
  code: string | null;
  parentId: string | null;
  level: number | null;
  position: number | null;
  version: number;
  translations: Record<string, { name: string; description: string | null; slug: string | null }>;
  missingLanguages: string[];
  deletedAt: string | null;
  updatedBy: string | null;
}

interface OutboxRow {
  event_type: string;
  aggregate_type: string;
  aggregate_id: string;
  sequence_number: string;
  payload: Record<string, unknown>;
  actor: { userId: string } | null;
}

interface CategoryNode {
  id: string;
  name: string;
  language: string;
  slug: string;
  description: string | null;
  position: number;
  children: Omit<CategoryNode, 'children'>[];
}

describe('catalog: terms', () => {
  let database: TestDatabase;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  const password = 'correct horse battery staple';
  let buyer: SessionBody;
  let ops: SessionBody;
  let admin: SessionBody;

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

  const create = (who: SessionBody, kind: string, body: Record<string, unknown>) =>
    request(server()).post(`/v1/admin/catalog/terms/${kind}`).set(bearer(who)).send(body);
  const update = (who: SessionBody, kind: string, id: string, body: Record<string, unknown>) =>
    request(server()).put(`/v1/admin/catalog/terms/${kind}/${id}`).set(bearer(who)).send(body);
  const remove = (who: SessionBody, kind: string, id: string) =>
    request(server()).delete(`/v1/admin/catalog/terms/${kind}/${id}`).set(bearer(who));
  const list = (who: SessionBody, kind: string, query = '') =>
    request(server()).get(`/v1/admin/catalog/terms/${kind}${query}`).set(bearer(who));
  const events = (aggregateId: string) =>
    master<OutboxRow>(
      'select event_type, aggregate_type, aggregate_id, sequence_number::text, payload, actor from catalog.outbox_events where aggregate_id = $1 order by sequence_number, event_type',
      [aggregateId],
    );

  beforeAll(async () => {
    database = await createTestDatabase();
    process.env.AUTH_TOKEN_SECRET = 'a-test-secret-that-is-long-enough-for-hs256';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
    buyer = await signUp('buyer@terms-test.eg');
    ops = await signUp('ops@terms-test.eg', 'ops');
    admin = await signUp('admin@terms-test.eg', 'admin');
  });

  afterAll(async () => {
    await app.close();
    await database.drop();
  });

  let supplements: TermBody;
  let vitamins: TermBody;

  it('lets an admin create a category with Arabic and English, making a slug per language', async () => {
    const response = await create(admin, 'categories', {
      position: 1,
      translations: {
        ar: { name: 'المكملات الغذائية والفيتامينات', description: 'مكملات وفيتامينات.' },
        en: { name: 'Supplements & Vitamins', description: 'Vitamins and minerals.' },
      },
    });
    expect(response.status).toBe(201);
    supplements = response.body as TermBody;
    expect(supplements).toMatchObject({
      kind: 'categories',
      code: null,
      parentId: null,
      level: 1,
      position: 1,
      version: 1,
      missingLanguages: [],
      deletedAt: null,
      updatedBy: admin.user.id,
      translations: {
        ar: {
          name: 'المكملات الغذائية والفيتامينات',
          description: 'مكملات وفيتامينات.',
          slug: 'المكملات-الغذائية-والفيتامينات',
        },
        en: {
          name: 'Supplements & Vitamins',
          description: 'Vitamins and minerals.',
          slug: 'supplements-vitamins',
        },
      },
    });

    const published = await events(supplements.id);
    expect(published.map((row) => row.event_type)).toEqual([
      'catalog.AuditRecorded',
      'catalog.CatalogTermUpdated',
    ]);
    expect(published[1]).toMatchObject({
      aggregate_type: 'category',
      sequence_number: '1',
      actor: { userId: admin.user.id },
      payload: {
        kind: 'category',
        termId: supplements.id,
        deleted: false,
        translations: {
          ar: { name: 'المكملات الغذائية والفيتامينات', slug: 'المكملات-الغذائية-والفيتامينات' },
          en: { name: 'Supplements & Vitamins', slug: 'supplements-vitamins' },
        },
      },
    });
    expect(published[0]?.payload).toMatchObject({
      action: 'category.created',
      entityType: 'catalog.category',
      entityId: supplements.id,
      changedFields: expect.arrayContaining(['translations.en.slug', 'position']) as string[],
      before: {},
    });
  });

  it('refuses buyers and ops on writes, and ops may read', async () => {
    const body = { translations: { ar: { name: 'علامة' } } };
    expect((await create(buyer, 'brands', body)).status).toBe(403);
    expect((await create(ops, 'brands', body)).status).toBe(403);
    expect((await list(buyer, 'categories')).status).toBe(403);
    const seen = await list(ops, 'categories');
    expect(seen.status).toBe(200);
    expect((seen.body as { terms: TermBody[] }).terms.map((term) => term.id)).toEqual([
      supplements.id,
    ]);
  });

  it('validates what each kind may carry and the languages it knows', async () => {
    const empty = await create(admin, 'brands', { translations: {} });
    expect(empty.status).toBe(422);
    expect(empty.body).toMatchObject({ code: 'catalog.translation_required' });

    const unknownLanguage = await create(admin, 'brands', {
      translations: { fr: { name: 'Marque' } },
    });
    expect(unknownLanguage.status).toBe(422);
    expect(unknownLanguage.body).toMatchObject({
      code: 'catalog.unknown_language',
      params: { language: 'fr' },
    });

    const brandWithParent = await create(admin, 'brands', {
      parentId: null,
      translations: { en: { name: 'B' } },
    });
    expect(brandWithParent.status).toBe(422);
    expect(brandWithParent.body).toMatchObject({
      code: 'catalog.field_not_allowed',
      params: { field: 'parentId' },
    });

    const speciesWithoutCode = await create(admin, 'species', {
      translations: { en: { name: 'Dogs' } },
    });
    expect(speciesWithoutCode.status).toBe(422);
    expect(speciesWithoutCode.body).toMatchObject({ code: 'catalog.code_required' });

    const badSlug = await create(admin, 'brands', {
      translations: { en: { name: 'B', slug: 'Not A Slug' } },
    });
    expect(badSlug.status).toBe(422);
    expect(badSlug.body).toMatchObject({ code: 'common.validation_failed' });

    expect((await create(admin, 'products', { translations: { en: { name: 'P' } } })).status).toBe(
      422,
    );
    expect(
      (await create(admin, 'brands', { translations: { en: { name: 'B' } }, extra: 1 })).status,
    ).toBe(422);
  });

  it('nests a category under a top-level one and refuses a bad parent', async () => {
    const nested = await create(admin, 'categories', {
      parentId: supplements.id,
      position: 2,
      translations: { ar: { name: 'فيتامينات' }, en: { name: 'Vitamins' } },
    });
    expect(nested.status).toBe(201);
    vitamins = nested.body as TermBody;
    expect(vitamins).toMatchObject({ parentId: supplements.id, level: 2, position: 2 });

    const underNested = await create(admin, 'categories', {
      parentId: vitamins.id,
      translations: { en: { name: 'Too deep' } },
    });
    expect(underNested.status).toBe(422);
    expect(underNested.body).toMatchObject({ code: 'catalog.invalid_parent' });

    const moveParentUnderChild = await update(admin, 'categories', supplements.id, {
      version: 1,
      parentId: vitamins.id,
    });
    expect(moveParentUnderChild.status).toBe(422);
    expect(moveParentUnderChild.body).toMatchObject({ code: 'catalog.has_children' });

    const topLevel = await list(ops, 'categories', '?topLevel=true');
    expect((topLevel.body as { terms: TermBody[] }).terms.map((term) => term.id)).toEqual([
      supplements.id,
    ]);
    const children = await list(ops, 'categories', `?parentId=${supplements.id}`);
    expect((children.body as { terms: TermBody[] }).terms.map((term) => term.id)).toEqual([
      vitamins.id,
    ]);
  });

  it('keeps the slug on a rename, takes a new one on request and never hands an old one to another term', async () => {
    const renamed = await update(admin, 'categories', supplements.id, {
      version: 1,
      translations: { en: { name: 'Supplements and vitamins' } },
    });
    expect(renamed.status).toBe(200);
    expect(renamed.body).toMatchObject({
      version: 2,
      translations: { en: { name: 'Supplements and vitamins', slug: 'supplements-vitamins' } },
    });

    const moved = await update(admin, 'categories', supplements.id, {
      version: 2,
      translations: { en: { name: 'Supplements and vitamins', slug: 'supplements-and-vitamins' } },
    });
    expect(moved.status).toBe(200);
    expect(moved.body).toMatchObject({
      version: 3,
      translations: { en: { slug: 'supplements-and-vitamins' } },
    });
    const history = await master<{ slug: string }>(
      'select slug from catalog.category_slugs where category_id = $1 and language_code = $2 order by created_at',
      [supplements.id, 'en'],
    );
    expect(history.map((row) => row.slug)).toEqual([
      'supplements-vitamins',
      'supplements-and-vitamins',
    ]);

    const takenOld = await create(admin, 'categories', {
      translations: { en: { name: 'Other', slug: 'supplements-vitamins' } },
    });
    expect(takenOld.status).toBe(409);
    expect(takenOld.body).toMatchObject({
      code: 'catalog.slug_taken',
      params: { language: 'en', slug: 'supplements-vitamins' },
    });

    const sameName = await create(admin, 'categories', {
      position: 5,
      translations: { en: { name: 'Supplements & vitamins' } },
    });
    expect(sameName.status).toBe(201);
    expect((sameName.body as TermBody).translations.en?.slug).toBe('supplements-vitamins-2');

    const stale = await update(admin, 'categories', supplements.id, { version: 2, position: 9 });
    expect(stale.status).toBe(409);
    expect(stale.body).toMatchObject({ code: 'common.version_conflict' });

    const same = await update(admin, 'categories', supplements.id, {
      version: 3,
      translations: { en: { name: 'Supplements and vitamins' } },
    });
    expect(same.status).toBe(200);
    expect((same.body as TermBody).version).toBe(3);
    expect((await events(supplements.id)).map((row) => row.sequence_number)).toEqual([
      '1',
      '1',
      '2',
      '2',
      '3',
      '3',
    ]);
  });

  it('shows what a term still lacks and filters by missing language', async () => {
    const arabicOnly = await create(admin, 'brands', { translations: { ar: { name: 'باير' } } });
    expect(arabicOnly.status).toBe(201);
    expect((arabicOnly.body as TermBody).missingLanguages).toEqual(['en']);
    const missing = await list(ops, 'brands', '?missingLanguage=en');
    expect((missing.body as { terms: TermBody[] }).terms.map((term) => term.id)).toEqual([
      (arabicOnly.body as TermBody).id,
    ]);
    const found = await list(ops, 'brands', '?q=%D8%A8%D8%A7%D9%8A');
    expect((found.body as { terms: TermBody[] }).terms).toHaveLength(1);
    expect((await list(ops, 'brands', '?q=zzz')).body).toEqual({ terms: [] });
  });

  it('keys species and pack units by code and keeps names unique where they must be', async () => {
    const dog = await create(admin, 'species', {
      code: 'dog',
      translations: { ar: { name: 'كلاب' }, en: { name: 'Dogs' } },
    });
    expect(dog.status).toBe(201);
    expect(dog.body).toMatchObject({ kind: 'species', code: 'dog', parentId: null, level: null });
    const again = await create(admin, 'species', {
      code: 'dog',
      translations: { en: { name: 'Dog' } },
    });
    expect(again.status).toBe(409);
    expect(again.body).toMatchObject({ code: 'catalog.code_taken', params: { code: 'dog' } });
    expect(
      (await create(admin, 'pack-units', { code: 'Box', translations: { en: { name: 'Box' } } }))
        .status,
    ).toBe(422);

    const bayer = await create(admin, 'manufacturers', { translations: { en: { name: 'Bayer' } } });
    expect(bayer.status).toBe(201);
    const bayerAgain = await create(admin, 'manufacturers', {
      translations: { en: { name: 'BAYER' } },
    });
    expect(bayerAgain.status).toBe(409);
    expect(bayerAgain.body).toMatchObject({
      code: 'catalog.name_taken',
      params: { language: 'en', name: 'BAYER' },
    });
  });

  it('serves buyers the tree, the brands and the species in their language, falling back by row', async () => {
    const arabic = await request(server()).get('/v1/catalog/categories');
    expect(arabic.status).toBe(200);
    expect(arabic.headers['content-language']).toBe('ar');
    const tree = (arabic.body as { categories: CategoryNode[] }).categories;
    expect(tree.map((node) => node.name)).toEqual([
      'المكملات الغذائية والفيتامينات',
      'Supplements & vitamins',
    ]);
    expect(tree[0]).toMatchObject({
      id: supplements.id,
      language: 'ar',
      slug: 'المكملات-الغذائية-والفيتامينات',
      children: [{ id: vitamins.id, name: 'فيتامينات', language: 'ar' }],
    });
    expect(tree[1]).toMatchObject({ language: 'en', slug: 'supplements-vitamins-2', children: [] });

    const english = await request(server()).get('/v1/catalog/categories?lang=en');
    expect((english.body as { categories: CategoryNode[] }).categories[0]).toMatchObject({
      name: 'Supplements and vitamins',
      slug: 'supplements-and-vitamins',
      language: 'en',
    });

    const brands = await request(server()).get('/v1/catalog/brands?lang=en');
    expect(brands.body).toEqual({
      brands: [{ id: expect.any(String) as string, name: 'باير', language: 'ar', slug: 'باير' }],
    });
    const species = await request(server()).get('/v1/catalog/species?lang=en');
    expect(species.body).toEqual({
      species: [{ id: expect.any(String) as string, code: 'dog', name: 'Dogs', language: 'en' }],
    });
  });

  it('serves one category by its address, old addresses included, with its alternates', async () => {
    const current = await request(server()).get(
      '/v1/catalog/categories/supplements-and-vitamins?lang=en',
    );
    expect(current.status).toBe(200);
    expect(current.body).toMatchObject({
      id: supplements.id,
      name: 'Supplements and vitamins',
      language: 'en',
      slug: 'supplements-and-vitamins',
      slugs: { ar: 'المكملات-الغذائية-والفيتامينات', en: 'supplements-and-vitamins' },
      parent: null,
      children: [{ id: vitamins.id, name: 'Vitamins', slug: 'vitamins' }],
    });

    const old = await request(server()).get('/v1/catalog/categories/supplements-vitamins?lang=en');
    expect(old.status).toBe(200);
    expect(old.body).toMatchObject({ id: supplements.id, slug: 'supplements-and-vitamins' });

    const child = await request(server()).get(
      `/v1/catalog/categories/${encodeURIComponent('فيتامينات')}`,
    );
    expect(child.status).toBe(200);
    expect(child.body).toMatchObject({
      id: vitamins.id,
      language: 'ar',
      parent: { id: supplements.id, slug: 'المكملات-الغذائية-والفيتامينات' },
      children: [],
    });

    // An address belongs to one language: the English one is unknown in Arabic.
    expect(
      (await request(server()).get('/v1/catalog/categories/supplements-and-vitamins')).status,
    ).toBe(404);
    expect((await request(server()).get('/v1/catalog/categories/no-such-category')).status).toBe(
      404,
    );
  });

  it('serves one brand by its address, for the brand pages', async () => {
    const brand = await request(server()).get(`/v1/catalog/brands/${encodeURIComponent('باير')}`);
    expect(brand.status).toBe(200);
    expect(brand.body).toEqual({
      id: expect.any(String) as string,
      name: 'باير',
      language: 'ar',
      slug: 'باير',
      description: null,
      slugs: { ar: 'باير' },
    });
    // The brand has no English text, so it has no English address either.
    expect((await request(server()).get('/v1/catalog/brands/bayer?lang=en')).status).toBe(404);
  });

  it('marks categories deleted but keeps them, and removes species outright', async () => {
    const parentInUse = await remove(admin, 'categories', supplements.id);
    expect(parentInUse.status).toBe(409);
    expect(parentInUse.body).toMatchObject({ code: 'catalog.term_in_use' });

    const child = await remove(admin, 'categories', vitamins.id);
    expect(child.status).toBe(200);
    expect((child.body as TermBody).deletedAt).toEqual(expect.any(String));
    expect((await remove(admin, 'categories', vitamins.id)).status).toBe(409);
    expect(
      (await update(admin, 'categories', vitamins.id, { version: 2, position: 1 })).body,
    ).toMatchObject({
      code: 'catalog.term_deleted',
    });
    const visible = await list(ops, 'categories');
    expect((visible.body as { terms: TermBody[] }).terms.map((term) => term.id)).not.toContain(
      vitamins.id,
    );
    const withDeleted = await list(ops, 'categories', '?includeDeleted=true');
    expect((withDeleted.body as { terms: TermBody[] }).terms.map((term) => term.id)).toContain(
      vitamins.id,
    );
    expect((await request(server()).get('/v1/catalog/categories')).body).toMatchObject({
      categories: [{ id: supplements.id, children: [] }, {}],
    });
    expect((await events(vitamins.id)).at(-1)?.payload).toMatchObject({
      deleted: true,
      termId: vitamins.id,
    });
    expect(
      (await request(server()).get(`/v1/catalog/categories/${encodeURIComponent('فيتامينات')}`))
        .status,
    ).toBe(404);

    const dogs = (await list(ops, 'species')).body as { terms: TermBody[] };
    const dog = dogs.terms[0];
    if (dog === undefined) throw new Error('no species');
    const gone = await remove(admin, 'species', dog.id);
    expect(gone.status).toBe(200);
    expect((await master('select 1 from catalog.species where code = $1', ['dog'])).length).toBe(0);
    expect(
      (await request(server()).get(`/v1/admin/catalog/terms/species/${dog.id}`).set(bearer(ops)))
        .status,
    ).toBe(404);
  });

  it('loads the launch terms once', async () => {
    const first = await request(server()).post('/v1/admin/catalog/launch-terms').set(bearer(admin));
    expect(first.status).toBe(200);
    const counts = await Promise.all(
      ['categories', 'species', 'pack-units'].map(async (kind) => [
        kind,
        ((await list(ops, kind, '?includeDeleted=true')).body as { terms: TermBody[] }).terms.map(
          (term) => term.code ?? term.translations.en?.slug ?? term.id,
        ),
      ]),
    );
    expect(first.body, JSON.stringify(counts)).toEqual({ created: 36, existing: 1 });
    const second = await request(server())
      .post('/v1/admin/catalog/launch-terms')
      .set(bearer(admin));
    expect(second.body).toEqual({ created: 0, existing: 37 });

    const tree = (await request(server()).get('/v1/catalog/categories?lang=en')).body as {
      categories: CategoryNode[];
    };
    expect(tree.categories.map((node) => node.slug)).toEqual([
      'supplements-and-vitamins',
      'over-the-counter-care',
      'clinic-consumables',
      'surgical-instruments',
      'supplements-vitamins-2',
      'diagnostics-and-test-kits',
      'clinic-equipment',
      'grooming-and-hygiene',
      'pet-food-and-therapeutic-diets',
      'pet-accessories',
    ]);
    const units = (await list(ops, 'pack-units')).body as { terms: TermBody[] };
    expect(units.terms.map((term) => term.code)).toContain('vial');
    expect(units.terms.every((term) => term.missingLanguages.length === 0)).toBe(true);
    expect(
      (await request(server()).post('/v1/admin/catalog/launch-terms').set(bearer(ops))).status,
    ).toBe(403);
  });
});
