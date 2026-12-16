import { describe, expect, it } from 'vitest';
import {
  approvalBody,
  approvalValuesOf,
  duplicateFilterFrom,
  duplicatesHref,
  failureOf,
  imageFetchFilterFrom,
  mergeBody,
  packOf,
  reasonKey,
  rejectBody,
  requestsHref,
  scorePercent,
  staffRequestFilterFrom,
} from '../src/lib/catalog/ops';
import {
  headerMatches,
  importRows,
  matchColumns,
  normalizeColumn,
  remapTable,
} from '../src/lib/csv-import';
import {
  channelsOf,
  deliveriesHref,
  deliveryFilterFrom,
  editorLanguages,
  parametersFrom,
  previewBody,
  templateBody,
  templateValuesFrom,
  templateValuesOf,
  testMessageBody,
  whatsAppBodyOf,
} from '../src/lib/notifications/forms';
import { receiptBody, receiptFilterFrom, receiptsHref, todayValue } from '../src/lib/stock/forms';

const ID_A = '0193d7b6-3f8c-7a3e-9c1d-0a1b2c3d4e5f';
const ID_B = '0193d7b6-3f8c-7a3e-9c1d-0a1b2c3d4e60';

const template = {
  key: 'seller_approved' as const,
  description: 'Sent when a seller is approved',
  enabled: true,
  channels: ['email', 'sms'] as ('email' | 'sms' | 'whatsapp')[],
  params: ['storeName'],
  translations: {
    ar: {
      subject: 'تم اعتماد متجرك',
      body: 'مرحباً، تم اعتماد {storeName}.',
      whatsapp: {
        templateName: 'seller_approved_ar',
        languageCode: 'ar_EG',
        reviewStatus: 'approved' as const,
        parameters: ['storeName'],
      },
    },
    en: { subject: null, body: 'Hello, {storeName} is approved.', whatsapp: null },
  },
  version: 3,
  updatedAt: '2026-12-15T08:00:00.000Z',
};

const formOf = (entries: Record<string, string | string[]>): FormData => {
  const formData = new FormData();
  for (const [key, value] of Object.entries(entries)) {
    for (const item of Array.isArray(value) ? value : [value]) formData.append(key, item);
  }
  return formData;
};

describe('notification templates', () => {
  it('flattens a template into form values and back into the PUT body', () => {
    const values = templateValuesOf(template);
    expect(values.enabled).toBe('true');
    expect(values.channels).toBe('email,sms');
    expect(values['translations.ar.whatsapp.parameters']).toBe('storeName');
    expect(values['translations.en.whatsapp.reviewStatus']).toBe('pending');
    expect(channelsOf(values)).toEqual(['email', 'sms']);

    const body = templateBody(values, ['ar', 'en'], 3);
    expect(body).toEqual({
      description: 'Sent when a seller is approved',
      enabled: true,
      channels: ['email', 'sms'],
      translations: {
        ar: {
          subject: 'تم اعتماد متجرك',
          body: 'مرحباً، تم اعتماد {storeName}.',
          whatsapp: {
            templateName: 'seller_approved_ar',
            languageCode: 'ar_EG',
            reviewStatus: 'approved',
            parameters: ['storeName'],
          },
        },
        en: { subject: null, body: 'Hello, {storeName} is approved.', whatsapp: null },
      },
      version: 3,
    });
  });

  it('reads the form, drops a language without a body and keeps an unticked switch off', () => {
    const values = templateValuesFrom(
      formOf({
        description: ' Approval ',
        channels: ['whatsapp', 'bogus'],
        'translations.ar.body': 'نص',
        'translations.ar.subject': ' ',
        'translations.ar.whatsapp.templateName': 'tpl',
        'translations.ar.whatsapp.languageCode': 'ar_EG',
        'translations.ar.whatsapp.reviewStatus': 'odd',
        'translations.ar.whatsapp.parameters': 'storeName, reason\nextra',
        'translations.en.body': '   ',
      }),
      ['ar', 'en'],
    );
    expect(values.enabled).toBe('');
    expect(values.channels).toBe('whatsapp');
    const body = templateBody(values, ['ar', 'en'], 1);
    expect(body.enabled).toBe(false);
    expect(Object.keys(body.translations)).toEqual(['ar']);
    expect(body.translations.ar?.subject).toBeNull();
    expect(body.translations.ar?.whatsapp).toEqual({
      templateName: 'tpl',
      languageCode: 'ar_EG',
      reviewStatus: 'pending',
      parameters: ['storeName', 'reason', 'extra'],
    });
    expect('description' in body).toBe(true);
    expect(parametersFrom(undefined)).toEqual([]);
  });

  it('shows the platform languages first and any extra language the template has', () => {
    expect(editorLanguages(template, ['ar', 'en'])).toEqual(['ar', 'en']);
    expect(
      editorLanguages(
        { ...template, translations: { ...template.translations, fr: template.translations.en } },
        ['en', 'ar'],
      ),
    ).toEqual(['en', 'ar', 'fr']);
  });

  it('sends only the typed preview values', () => {
    expect(
      previewBody(
        'ar',
        ['storeName', 'reason'],
        formOf({ 'values.storeName': ' Vet Store ', 'values.reason': '' }),
      ),
    ).toEqual({
      language: 'ar',
      values: { storeName: 'Vet Store' },
    });
    expect(previewBody('en', ['storeName'], formOf({}))).toEqual({ language: 'en' });
  });
});

describe('delivery log', () => {
  it('keeps the filters the API knows and builds the page link', () => {
    const filter = deliveryFilterFrom({
      status: 'failed',
      channel: 'fax',
      templateKey: 'stock_low',
      userId: ID_A.toUpperCase(),
      before: '',
    });
    expect(filter).toEqual({ status: 'failed', templateKey: 'stock_low', userId: ID_A });
    expect(deliveriesHref(filter, 'abc')).toBe(
      `/admin/notifications/deliveries?userId=${ID_A}&status=failed&templateKey=stock_low&before=abc`,
    );
    expect(deliveriesHref({})).toBe('/admin/notifications/deliveries');
  });

  it('reads a WhatsApp body and leaves text alone', () => {
    expect(
      whatsAppBodyOf({
        channel: 'whatsapp',
        body: JSON.stringify({ templateName: 't', languageCode: 'ar_EG', parameters: ['A', 2] }),
      }),
    ).toEqual({ templateName: 't', languageCode: 'ar_EG', parameters: ['A', '2'] });
    expect(whatsAppBodyOf({ channel: 'sms', body: '{"templateName":"t"}' })).toBeUndefined();
    expect(whatsAppBodyOf({ channel: 'whatsapp', body: 'plain' })).toBeUndefined();
    expect(whatsAppBodyOf({ channel: 'whatsapp', body: null })).toBeUndefined();
  });

  it('builds the test message body with the ticked channels', () => {
    expect(testMessageBody({ userId: ` ${ID_A.toUpperCase()} ` }, ['email'])).toEqual({
      userId: ID_A,
      channels: ['email'],
    });
    expect(testMessageBody({ userId: ID_A }, [])).toEqual({ userId: ID_A });
  });
});

describe('own stock', () => {
  it('builds the receipt body and leaves the reference and the day out when empty', () => {
    expect(
      receiptBody({
        offerId: ID_A.toUpperCase(),
        quantity: ' 12 ',
        unitCost: ' 15.50 ',
        reference: '',
        receivedOn: '',
      }),
    ).toEqual({ offerId: ID_A, quantity: 12, unitCost: '15.50' });
    expect(
      receiptBody({
        offerId: ID_A,
        quantity: 'x',
        unitCost: '1',
        reference: 'INV-7',
        receivedOn: '2026-12-01',
      }),
    ).toEqual({
      offerId: ID_A,
      quantity: Number.NaN,
      unitCost: '1',
      reference: 'INV-7',
      receivedOn: '2026-12-01',
    });
  });

  it('keeps the log filters the API knows and builds the page link', () => {
    const filter = receiptFilterFrom({
      offerId: ID_A,
      sellerId: 'nope',
      receivedFrom: '2026-12-01',
      receivedTo: '1/12/2026',
      cursor: 'c1',
    });
    expect(filter).toEqual({ offerId: ID_A, receivedFrom: '2026-12-01', cursor: 'c1' });
    expect(receiptsHref({ offerId: ID_A }, 'c2')).toBe(`/admin/stock?offerId=${ID_A}&cursor=c2`);
    expect(receiptsHref({})).toBe('/admin/stock');
    expect(todayValue(new Date('2026-12-15T23:30:00Z'))).toBe('2026-12-15');
  });
});

describe('duplicates', () => {
  it('reads the finder filters and pages', () => {
    expect(duplicateFilterFrom({ minScore: '0.75', page: '3', productId: ID_A })).toEqual({
      minScore: 0.75,
      page: 3,
      productId: ID_A,
    });
    expect(duplicateFilterFrom({ minScore: '2', page: '1' })).toEqual({});
    expect(duplicatesHref({ minScore: 0.6 }, 2)).toBe(
      '/admin/catalog/duplicates?minScore=0.6&page=2',
    );
    expect(duplicatesHref({}, 1)).toBe('/admin/catalog/duplicates');
  });

  it('words the score and the reasons', () => {
    expect(scorePercent(0.845)).toBe(85);
    expect(scorePercent(1.2)).toBe(100);
    expect(reasonKey('same_brand')).toBe('sameBrand');
    expect(reasonKey('odd')).toBeUndefined();
    expect(packOf({ packQuantity: 100, packUnitCode: 'ml' })).toBe('100 ml');
    expect(packOf({ packQuantity: null, packUnitCode: null })).toBe('');
  });

  it('sends both versions with the merge', () => {
    const survivor = { id: ID_A, version: 4 };
    const duplicate = { id: ID_B, version: 2 };
    expect(mergeBody(duplicate as never, survivor as never)).toEqual({
      duplicateId: ID_B,
      version: 4,
      duplicateVersion: 2,
    });
  });
});

describe('product requests (staff)', () => {
  const request = {
    id: ID_A,
    sellerId: ID_B,
    sellerName: 'Vet Store',
    requestedBy: ID_B,
    status: 'open' as const,
    productName: 'أموكسيسيلين ١٠٪',
    nameLanguage: 'ar',
    brandText: null,
    barcode: '6221234567890',
    packText: '100 ml',
    categoryId: ID_B,
    details: null,
    detailsLanguage: null,
    images: [],
    productId: null,
    reason: null,
    decidedBy: null,
    decidedAt: null,
    version: 1,
    createdAt: '2026-12-15T08:00:00.000Z',
    updatedAt: '2026-12-15T08:00:00.000Z',
  };

  it('opens the queue on the open requests unless asked for all', () => {
    expect(staffRequestFilterFrom({})).toEqual({ status: 'open' });
    expect(staffRequestFilterFrom({ status: 'all', sellerId: ID_B })).toEqual({ sellerId: ID_B });
    expect(staffRequestFilterFrom({ status: 'rejected' })).toEqual({ status: 'rejected' });
    expect(requestsHref({ status: 'open' }, ID_A)).toBe(
      `/admin/catalog/requests?status=open&cursor=${ID_A}`,
    );
    expect(requestsHref({})).toBe('/admin/catalog/requests?status=all');
  });

  it('prefills the draft from the request and builds either approval body', () => {
    const values = approvalValuesOf(request);
    expect(values.mode).toBe('draft');
    expect(values['translations.ar.name']).toBe('أموكسيسيلين ١٠٪');
    expect(values.barcode).toBe('6221234567890');
    expect(
      approvalBody({ ...values, mode: 'link', productId: ID_B.toUpperCase() }, ['ar', 'en'], 1),
    ).toEqual({
      version: 1,
      productId: ID_B,
    });
    expect(
      approvalBody(
        {
          ...values,
          taxCategory: 'standard',
          packQuantity: '100',
          packUnitCode: 'ml',
          dispensingClass: 'odd',
        },
        ['ar', 'en'],
        1,
      ),
    ).toEqual({
      version: 1,
      product: {
        categoryId: ID_B,
        brandId: null,
        manufacturerId: null,
        barcode: '6221234567890',
        packQuantity: 100,
        packUnitCode: 'ml',
        dispensingClass: 'otc',
        storageClass: 'ambient',
        taxCategory: 'standard',
        translations: { ar: { name: 'أموكسيسيلين ١٠٪' } },
      },
    });
    expect(rejectBody({ reason: ' Regulated item ' }, 2)).toEqual({
      version: 2,
      reason: 'Regulated item',
    });
  });
});

describe('picture fetches', () => {
  it('reads the filters and words a failure', () => {
    expect(imageFetchFilterFrom({ status: 'failed', productId: ID_A, cursor: 'x' })).toEqual({
      status: 'failed',
      productId: ID_A,
    });
    expect(failureOf('http_error: 404')).toEqual({ key: 'httpError', detail: '404' });
    expect(failureOf('private_address')).toEqual({ key: 'privateAddress' });
    expect(failureOf('something_new')).toEqual({});
    expect(failureOf(null)).toEqual({});
  });
});

describe('CSV column mapping', () => {
  it('matches columns by their normalised names', () => {
    expect(normalizeColumn('﻿ Name (AR) ')).toBe('name_ar');
    expect(normalizeColumn('Pack-Quantity')).toBe('pack_quantity');
    expect(
      matchColumns(['name_ar', 'barcode', 'pack_quantity'], ['Barcode', 'Name (AR)', 'Price']),
    ).toEqual({
      name_ar: 'Name (AR)',
      barcode: 'Barcode',
      pack_quantity: undefined,
    });
  });

  it('knows when a header can go as it is', () => {
    expect(headerMatches(['name_ar', 'barcode'], ['barcode'])).toBe(true);
    expect(headerMatches(['name_ar', 'barcode'], ['Barcode'])).toBe(false);
    expect(headerMatches(['name_ar', 'barcode'], ['barcode', 'barcode'])).toBe(false);
    expect(headerMatches(['name_ar'], [])).toBe(false);
  });

  it('rewrites the rows under the template header, dropping what is not mapped', () => {
    const rows = [
      { Barcode: '123', 'Name (AR)': 'اسم', Price: '9' },
      { Barcode: '456', 'Name (AR)': '', Price: '8' },
    ];
    expect(
      remapTable(rows, ['name_ar', 'barcode', 'pack_quantity'], {
        name_ar: 'Name (AR)',
        barcode: 'Barcode',
        pack_quantity: undefined,
      }),
    ).toEqual([
      ['name_ar', 'barcode'],
      ['اسم', '123'],
      ['', '456'],
    ]);
  });

  it('turns warnings into table rows like errors', () => {
    expect(
      importRows([
        { pointer: '/rows/3/name_ar', code: 'catalog.possible_duplicate', detail: 'Looks like X' },
        { code: 'x', detail: 'whole file' },
      ]),
    ).toEqual([
      { row: 3, column: 'name_ar', code: 'catalog.possible_duplicate', message: 'Looks like X' },
      { row: undefined, column: undefined, code: 'x', message: 'whole file' },
    ]);
  });
});
