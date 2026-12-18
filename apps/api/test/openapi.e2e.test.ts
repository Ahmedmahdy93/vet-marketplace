import 'reflect-metadata';
import {
  Body,
  Controller,
  Get,
  type INestApplication,
  Post,
  Query,
  type Type,
} from '@nestjs/common';
import type { OpenAPIObject, OperationObject } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { MoneyAmount, ProblemDetailsSchema } from '@vet/contracts';
import { DECIMAL_STRING_PATTERN } from '@vet/money';
import { readFile } from 'node:fs/promises';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/create-app.js';
import { OPENAPI_FILE, openApiDocument } from '../src/openapi/document.js';
import { Public } from '../src/shared/auth/index.js';

type App = Parameters<typeof request>[0];

const CreateQuote = z.strictObject({
  amount: MoneyAmount,
  note: z.string().max(200).optional(),
});

const SearchQuery = z.strictObject({
  q: z.string().min(1),
  page: z.coerce.number().int().min(1).default(1),
});

/** Routes that exist only in this test: a body with an amount, and a strict query schema. */
@Public()
@Controller('probe')
class ProbeController {
  @Post('quotes')
  create(
    @Body({ schema: CreateQuote }) body: z.infer<typeof CreateQuote>,
  ): z.infer<typeof CreateQuote> {
    return body;
  }

  @Get('search')
  search(
    @Query({ schema: SearchQuery }) query: z.infer<typeof SearchQuery>,
  ): z.infer<typeof SearchQuery> {
    return query;
  }
}

async function startApp(controllers: Type<unknown>[] = []): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule], controllers }).compile();
  const app = configureApp(moduleRef.createNestApplication({ logger: false }));
  await app.init();
  return app;
}

function operationsOf(document: OpenAPIObject): OperationObject[] {
  return Object.values(document.paths).flatMap((item) =>
    (['get', 'post', 'put', 'patch', 'delete'] as const).flatMap((method) => item[method] ?? []),
  );
}

describe('the committed OpenAPI document', () => {
  // Starting the whole app takes a few seconds, more while `pnpm check` runs every package at once.
  it('matches what the app would generate now', { timeout: 60_000 }, async () => {
    const app = await startApp();
    try {
      const committed: unknown = JSON.parse(await readFile(OPENAPI_FILE, 'utf8'));
      expect(
        openApiDocument(app),
        'apps/api/openapi.json is stale: run `pnpm openapi` and commit the result',
      ).toEqual(committed);
    } finally {
      await app.close();
    }
  });
});

describe('OpenAPI from the route schemas', () => {
  let app: INestApplication;
  let document: OpenAPIObject;
  const server = (): App => app.getHttpServer() as App;

  beforeAll(async () => {
    app = await startApp([ProbeController]);
    document = openApiDocument(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it('is OpenAPI 3.1 with one operation id per route, derived from the controller and method', () => {
    expect(document.openapi).toBe('3.1.0');
    expect(document.paths['/v1/health']?.get?.operationId).toBe('health.check');
    expect(document.paths['/v1/probe/quotes']?.post?.operationId).toBe('probe.create');
  });

  it('documents a body schema exactly: Money as a shared component, unknown fields refused', () => {
    expect(document.paths['/v1/probe/quotes']?.post?.requestBody).toMatchObject({
      content: {
        'application/json': {
          schema: {
            type: 'object',
            properties: {
              amount: { $ref: '#/components/schemas/Money' },
              note: { type: 'string', maxLength: 200 },
            },
            required: ['amount'],
            additionalProperties: false,
          },
        },
      },
    });
    expect(document.components?.schemas?.Money).toMatchObject({
      type: 'string',
      pattern: DECIMAL_STRING_PATTERN.source,
    });
  });

  it('documents a query schema as one parameter per field', () => {
    expect(document.paths['/v1/probe/search']?.get?.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'q', in: 'query', required: true }),
        expect.objectContaining({ name: 'page', in: 'query', required: false }),
      ]),
    );
  });

  it('gives every operation the lang parameter and problem details for every error', () => {
    const operations = operationsOf(document);
    expect(operations.length).toBeGreaterThanOrEqual(3);
    for (const operation of operations) {
      expect(operation.parameters).toContainEqual(
        expect.objectContaining({
          name: 'lang',
          in: 'query',
          required: false,
          schema: { type: 'string', enum: ['ar', 'en'], default: 'ar' },
        }),
      );
      const problem = {
        content: {
          'application/problem+json': { schema: { $ref: '#/components/schemas/ProblemDetails' } },
        },
      };
      expect(operation.responses).toMatchObject({ '4XX': problem, '5XX': problem });
    }
    expect(Object.keys(document.components?.schemas ?? {})).toEqual([
      'AcceptedQuote',
      'Address',
      'AdminOrganization',
      'AdminOrganizationPage',
      'AdminOrganizationSummary',
      'AdminUser',
      'AnalyticsReplay',
      'AnalyticsStatus',
      'AuditEntry',
      'BestOffer',
      'Brand',
      'BrandDetails',
      'Cart',
      'CartDelivery',
      'CartGroup',
      'CartLine',
      'CartProduct',
      'CartReorder',
      'CartReorderLine',
      'CartSeller',
      'CatalogImportResult',
      'CatalogProduct',
      'CatalogTerm',
      'CatalogTermTranslation',
      'CatalogTermTranslationInput',
      'Category',
      'CategoryChild',
      'CategoryDetails',
      'Checkout',
      'CheckoutOrder',
      'Claim',
      'ClaimAnswer',
      'ClaimDecision',
      'ClaimDetail',
      'ClaimLine',
      'ClaimPage',
      'ClaimPhoto',
      'ClaimPhotoUrl',
      'ClaimStep',
      'CommissionAgreement',
      'CommissionPromoPeriod',
      'CommissionRate',
      'CommissionSource',
      'CommissionTerms',
      'Consents',
      'Delivery',
      'DeliveryZone',
      'DownloadUrl',
      'DuplicatePair',
      'DuplicateProduct',
      'Features',
      'FeatureSwitch',
      'ImageFetch',
      'InstapayAccount',
      'Invite',
      'InviteCreated',
      'InvoiceAddress',
      'Language',
      'LaunchTermsResult',
      'Member',
      'MessagePreview',
      'Money',
      'NotificationTemplate',
      'NotificationTemplateTranslation',
      'NotificationTemplateTranslationInput',
      'Offer',
      'OfferImportResult',
      'Order',
      'OrderInvoice',
      'OrderInvoiceLine',
      'OrderLine',
      'OrderOverdue',
      'OrderShipment',
      'OrderShipTo',
      'OrderStatusChange',
      'OrderSummary',
      'OrderSummaryPage',
      'OrderTotals',
      'Organization',
      'OtpRequested',
      'Payment',
      'PaymentMethods',
      'PaymentPage',
      'PaymentProof',
      'PaymentProofFileUrl',
      'PendingVerification',
      'Percent',
      'PriceTier',
      'PriceTierInput',
      'ProblemDetails',
      'ProblemError',
      'Product',
      'ProductImage',
      'ProductIngredient',
      'ProductIngredientInput',
      'ProductMergeResult',
      'ProductRequest',
      'ProductRequestApproval',
      'ProductRequestInput',
      'ProductSummary',
      'ProductTranslation',
      'ProductTranslationInput',
      'ProductViewRequest',
      'Profile',
      'Quote',
      'QuoteLine',
      'QuoteProduct',
      'QuoteRequest',
      'QuoteRequestForSeller',
      'QuoteRequestItem',
      'QuoteRequestPage',
      'Region',
      'ReportPeriod',
      'SearchFacets',
      'SearchResult',
      'Seller',
      'SellerInvite',
      'SellerInviteCreated',
      'SellerMember',
      'SellerOffer',
      'SellerQuote',
      'SellerQuoteDetail',
      'SellerQuoteItem',
      'SellerQuotePage',
      'SellerStatusChange',
      'Session',
      'Settings',
      'SettlementPayment',
      'SettlementRunQueued',
      'SettlementStatement',
      'SettlementStatementDetail',
      'SettlementStatementLine',
      'SettlementStatementPage',
      'Species',
      'StatementAdjustment',
      'StatementAdjustmentPage',
      'StatementClaimCredit',
      'StockLevel',
      'StockReceipt',
      'StopWords',
      'StoreSalesReport',
      'StoreTopProducts',
      'SynonymGroup',
      'TaxCategory',
      'TaxRate',
      'TestMessageResult',
      'UploadPolicy',
      'UserName',
      'Verification',
      'VerificationDocument',
      'WhatsAppTemplate',
      'WhatsAppTemplateInput',
    ]);
  });

  it('documents the health response', () => {
    expect(document.paths['/v1/health']?.get?.responses).toMatchObject({
      200: {
        content: {
          'application/json': {
            schema: { type: 'object', properties: { status: { enum: ['ok'] } } },
          },
        },
      },
    });
  });

  it('accepts amounts only as decimal strings, Arabic-Indic digits included', async () => {
    const ok = await request(server()).post('/v1/probe/quotes').send({ amount: '١٥٠.٧٥' });
    expect(ok.status).toBe(201);
    expect(ok.body).toEqual({ amount: '150.75' });

    const asNumber = await request(server()).post('/v1/probe/quotes').send({ amount: 150.75 });
    expect(asNumber.status).toBe(422);
    const tooPrecise = await request(server())
      .post('/v1/probe/quotes')
      .send({ amount: '1.123456' });
    expect(tooPrecise.status).toBe(422);
  });

  it('lets lang through a strict query schema, and nothing else unknown', async () => {
    const ok = await request(server()).get('/v1/probe/search?q=x&lang=en');
    expect(ok.status).toBe(200);
    expect(ok.body).toEqual({ q: 'x', page: 1 });
    expect(ok.headers['content-language']).toBe('en');

    const unknown = await request(server()).get('/v1/probe/search?q=x&other=1');
    expect(unknown.status).toBe(422);
    // The documented error body is what the API really sends.
    const problem = ProblemDetailsSchema.parse(unknown.body);
    expect(problem.errors).toContainEqual(
      expect.objectContaining({ code: 'validation.unrecognized_key', pointer: '/other' }),
    );
    const missing = await request(server()).get('/v1/nothing-here');
    expect(ProblemDetailsSchema.parse(missing.body).code).toBe('common.not_found');
  });
});
