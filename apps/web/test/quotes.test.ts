import { describe, expect, it } from 'vitest';
import {
  acceptBody,
  answerDefaults,
  answerItems,
  chosenAddress,
  draftItemsFromCart,
  isDiscounted,
  keptList,
  MAX_QUOTE_ITEMS,
  MAX_QUOTE_QUANTITY,
  myQuotePath,
  myQuotesHref,
  myQuotesPath,
  newQuoteRequestPath,
  pricedCount,
  quoteForCartHref,
  quoteForProductHref,
  quoteRequestBody,
  quoteRequestFieldNames,
  quoteRequestFilterFrom,
  quoteRequestPath,
  quoteRequestsHref,
  quotesPath,
  quoteSourceFrom,
  reasonBody,
  sellerQuoteFilterFrom,
  sentFrom,
  sentRequestHref,
  sourceParams,
  storeChoices,
  submitFieldNames,
  submitQuoteBody,
  validDayOf,
  validityDays,
  validUntilOf,
} from '../src/lib/quotes/forms';

const ORG = '0193b0a0-1234-7abc-8def-0123456789ab';
const SELLER = '0193b0a0-2345-7abc-8def-0123456789ab';
const OTHER_SELLER = '0193b0a0-3456-7abc-8def-0123456789ab';
const PLATFORM = '0193b0a0-4567-7abc-8def-0123456789ab';
const REQUEST = '0193b0a0-5678-7abc-9def-0123456789ab';
const QUOTE = '0193b0a0-6789-7abc-9def-0123456789ab';
const PRODUCT_A = '0193b0a0-789a-7abc-8def-0123456789ab';
const PRODUCT_B = '0193b0a0-89ab-7abc-8def-0123456789ab';
const PRODUCT_C = '0193b0a0-9abc-7abc-8def-0123456789ab';
const ITEM_A = '0193b0a0-abcd-7abc-8def-0123456789ab';
const ITEM_B = '0193b0a0-bcde-7abc-8def-0123456789ab';
const OFFER_A = '0193b0a0-cdef-7abc-8def-0123456789ab';
const OFFER_B = '0193b0a0-def0-7abc-8def-0123456789ab';

/** A winter day in Cairo is UTC+2, a summer day (daylight saving time since 2023) UTC+3. */
const WINTER_NOON = new Date('2027-01-15T10:00:00Z');

const form = (entries: [string, string][]): FormData => {
  const data = new FormData();
  for (const [key, value] of entries) data.append(key, value);
  return data;
};

describe('quote paths', () => {
  it('name the buyer and store pages', () => {
    expect(quotesPath(ORG)).toBe(`/organizations/${ORG}/quotes`);
    expect(quoteRequestPath(ORG, REQUEST)).toBe(`/organizations/${ORG}/quotes/${REQUEST}`);
    expect(newQuoteRequestPath(ORG)).toBe(`/organizations/${ORG}/quotes/new`);
    expect(myQuotesPath(SELLER)).toBe(`/seller/${SELLER}/quotes`);
    expect(myQuotePath(SELLER, QUOTE)).toBe(`/seller/${SELLER}/quotes/${QUOTE}`);
  });

  it('start a request from a product, with or without its packs, or from the cart', () => {
    expect(quoteForProductHref(ORG, PRODUCT_A, 12)).toBe(
      `/organizations/${ORG}/quotes/new?productId=${PRODUCT_A}&quantity=12`,
    );
    expect(quoteForProductHref(ORG, PRODUCT_A)).toBe(
      `/organizations/${ORG}/quotes/new?productId=${PRODUCT_A}`,
    );
    expect(quoteForCartHref(ORG)).toBe(`/organizations/${ORG}/quotes/new?from=cart`);
    expect(sentRequestHref(ORG, REQUEST)).toBe(`/organizations/${ORG}/quotes/${REQUEST}?sent=1`);
  });
});

describe('quote lists', () => {
  it('read the buyer filter, dropping what the API would refuse', () => {
    expect(quoteRequestFilterFrom({ status: 'open', cursor: REQUEST.toUpperCase() })).toEqual({
      status: 'open',
      cursor: REQUEST,
    });
    expect(quoteRequestFilterFrom({ status: 'submitted', cursor: 'nope' })).toEqual({});
    expect(quoteRequestsHref(ORG, { status: 'closed' }, REQUEST)).toBe(
      `/organizations/${ORG}/quotes?status=closed&cursor=${REQUEST}`,
    );
    expect(quoteRequestsHref(ORG, {})).toBe(`/organizations/${ORG}/quotes`);
  });

  it("read the store's filter by its quote's status", () => {
    expect(sellerQuoteFilterFrom({ status: ['submitted', 'open'] })).toEqual({
      status: 'submitted',
    });
    expect(sellerQuoteFilterFrom({ status: 'open' })).toEqual({});
    expect(myQuotesHref(SELLER, { status: 'requested' })).toBe(
      `/seller/${SELLER}/quotes?status=requested`,
    );
  });

  it('know a request that was just sent and count the stores that gave prices', () => {
    expect(sentFrom({ sent: '1' })).toBe(true);
    expect(sentFrom({ sent: 'yes' })).toBe(false);
    expect(pricedCount([{ revision: 0 }, { revision: 1 }, { revision: 3 }])).toBe(2);
  });

  it('show the list price only under a lower quoted price', () => {
    expect(isDiscounted({ unitPrice: '95.00', listUnitPrice: '100.00' })).toBe(true);
    expect(isDiscounted({ unitPrice: '100', listUnitPrice: '100.00' })).toBe(false);
  });
});

describe('where a new request starts', () => {
  it('takes the cart, or one product with its packs', () => {
    expect(quoteSourceFrom({ from: 'cart', productId: PRODUCT_A })).toEqual({ kind: 'cart' });
    expect(quoteSourceFrom({ productId: PRODUCT_A.toUpperCase(), quantity: '40' })).toEqual({
      kind: 'product',
      productId: PRODUCT_A,
      quantity: 40,
    });
  });

  it('asks one pack when the quantity is missing or wrong, and caps it', () => {
    expect(quoteSourceFrom({ productId: PRODUCT_A })).toMatchObject({ quantity: 1 });
    expect(quoteSourceFrom({ productId: PRODUCT_A, quantity: '2.5' })).toMatchObject({
      quantity: 1,
    });
    expect(quoteSourceFrom({ productId: PRODUCT_A, quantity: '9999999' })).toMatchObject({
      quantity: MAX_QUOTE_QUANTITY,
    });
  });

  it('has nothing to start from without a product or the cart', () => {
    expect(quoteSourceFrom({})).toBeUndefined();
    expect(quoteSourceFrom({ productId: 'aspirin' })).toBeUndefined();
  });

  it('carries the source through the address form', () => {
    expect(sourceParams({ kind: 'cart' })).toEqual({ from: 'cart' });
    expect(sourceParams({ kind: 'product', productId: PRODUCT_A, quantity: 3 })).toEqual({
      productId: PRODUCT_A,
      quantity: '3',
    });
  });

  it("turns the cart's lines into one item per product, adding the stores' lines up", () => {
    expect(
      draftItemsFromCart([
        { productId: PRODUCT_A, quantity: 2 },
        { productId: PRODUCT_B, quantity: 5 },
        { productId: PRODUCT_A, quantity: 3 },
      ]),
    ).toEqual([
      { productId: PRODUCT_A, quantity: 5 },
      { productId: PRODUCT_B, quantity: 5 },
    ]);
  });

  it('keeps at most twenty products', () => {
    const lines = Array.from({ length: 25 }, (_, at) => ({
      productId: `product-${String(at)}`,
      quantity: 1,
    }));
    const items = draftItemsFromCart(lines);
    expect(items).toHaveLength(MAX_QUOTE_ITEMS);
    expect(items.at(-1)?.productId).toBe('product-19');
  });
});

describe('the address of a new request', () => {
  const home = { id: 'a1', isDefault: false };
  const main = { id: 'a2', isDefault: true };
  const clinic = { id: 'a3', isDefault: false };
  const addresses = [home, main, clinic];

  it("takes the address asked for, else the cart's, else the default, else the first", () => {
    expect(chosenAddress(addresses, { addressId: 'A3' }, 'a1')).toBe(clinic);
    expect(chosenAddress(addresses, {}, 'a1')).toBe(home);
    expect(chosenAddress(addresses, { addressId: 'gone' }, 'gone')).toBe(main);
    expect(chosenAddress([home, clinic], {}, null)).toBe(home);
    expect(chosenAddress([] as typeof addresses, {})).toBeUndefined();
  });
});

describe('asking stores', () => {
  const offer = (productId: string, id: string, name: string, isPlatform = false) => ({
    productId,
    seller: { id, name, isPlatform },
  });

  it('lists the stores selling more of the products first, then in the order offers came', () => {
    const stores = storeChoices([
      offer(PRODUCT_A, SELLER, 'Nile Vet'),
      offer(PRODUCT_A, PLATFORM, 'Platform', true),
      offer(PRODUCT_B, OTHER_SELLER, 'Delta Supplies'),
      offer(PRODUCT_B, PLATFORM, 'Platform', true),
      offer(PRODUCT_B, PLATFORM, 'Platform', true),
    ]);
    expect(stores.map((store) => [store.sellerId, store.productIds])).toEqual([
      [PLATFORM, [PRODUCT_A, PRODUCT_B]],
      [SELLER, [PRODUCT_A]],
      [OTHER_SELLER, [PRODUCT_B]],
    ]);
    expect(stores[0]).toMatchObject({ name: 'Platform', isPlatform: true });
  });

  it("reads the request's form: products still ticked with their packs, stores and note", () => {
    const body = quoteRequestBody(
      form([
        ['addressId', 'a1'],
        ['productId', PRODUCT_A],
        ['quantity-' + PRODUCT_A, '12'],
        ['productId', PRODUCT_C],
        ['quantity-' + PRODUCT_C, 'ten'],
        ['quantity-' + PRODUCT_B, '4'],
        ['sellerIds', SELLER],
        ['sellerIds', SELLER],
        ['sellerIds', OTHER_SELLER],
        ['note', '  Before the 20th please  '],
      ]),
    );
    expect(body).toEqual({
      addressId: 'a1',
      items: [
        { productId: PRODUCT_A, quantity: 12 },
        { productId: PRODUCT_C, quantity: 0 },
      ],
      sellerIds: [SELLER, OTHER_SELLER],
      note: 'Before the 20th please',
    });
    expect(quoteRequestBody(form([['note', ' ']]))).toEqual({
      addressId: '',
      items: [],
      sellerIds: [],
    });
  });

  it("names the API's fields after the form's", () => {
    const names = quoteRequestFieldNames({
      items: [{ productId: PRODUCT_A }, { productId: PRODUCT_C }],
      sellerIds: [SELLER],
    });
    expect(names['items.1.quantity']).toBe(`quantity-${PRODUCT_C}`);
    expect(names['items.0']).toBe(`quantity-${PRODUCT_A}`);
    expect(names['sellerIds.0']).toBe(`seller-${SELLER}`);
  });

  it('keeps the values a failed form sent several times', () => {
    expect(keptList({ productId: `${PRODUCT_A},${PRODUCT_B}` }, 'productId')).toEqual([
      PRODUCT_A,
      PRODUCT_B,
    ]);
    expect(keptList({}, 'sellerIds')).toEqual([]);
  });
});

describe("the buyer's answer to a quote", () => {
  it('accepts with the method ticked, else the first the store takes', () => {
    expect(
      acceptBody(
        form([
          ['paymentMethod', 'instapay'],
          ['closeOtherQuotes', 'on'],
        ]),
        3,
        ['cod', 'instapay'],
      ),
    ).toEqual({ version: 3, paymentMethod: 'instapay', closeOtherQuotes: true });
    expect(acceptBody(form([['paymentMethod', 'card']]), 3, ['instapay'])).toEqual({
      version: 3,
      paymentMethod: 'instapay',
      closeOtherQuotes: false,
    });
  });

  it('sends a reason only when one is typed', () => {
    expect(reasonBody(2, '  Too expensive ')).toEqual({ version: 2, reason: 'Too expensive' });
    expect(reasonBody(2, '   ')).toEqual({ version: 2 });
  });
});

describe("the store's prices", () => {
  it('lets the prices hold from today to the 29th day after it, a week by default', () => {
    expect(validityDays(WINTER_NOON)).toEqual({
      min: '2027-01-15',
      max: '2027-02-13',
      suggested: '2027-01-22',
    });
    // 23:30 UTC is already the next day in Cairo.
    expect(validityDays(new Date('2027-01-15T23:30:00Z')).min).toBe('2027-01-16');
  });

  it('keeps the last day within 30 days when the clocks go back in October in between', () => {
    // 00:30 on 1 October 2027 in Cairo (summer time): the 30 October ends 30 days and half an
    // hour later, because 28 October lasts 25 hours, so the API would refuse it.
    const firstHour = new Date('2027-09-30T21:30:00Z');
    expect(validityDays(firstHour)).toMatchObject({ min: '2027-10-01', max: '2027-10-29' });
    const ends = (day: string) => Date.parse(validUntilOf(day)) - firstHour.getTime();
    expect(ends(validityDays(firstHour).max)).toBeLessThanOrEqual(30 * 24 * 60 * 60 * 1000);
    // An hour later the 29th day after today fits again.
    expect(validityDays(new Date('2027-09-30T22:30:00Z')).max).toBe('2027-10-30');
  });

  it('holds prices through the end of the Cairo day picked, and reads that day back', () => {
    expect(validUntilOf('2027-01-22')).toBe('2027-01-22T21:59:59.000Z');
    expect(validUntilOf('2027-07-10')).toBe('2027-07-10T20:59:59.000Z');
    expect(validDayOf('2027-01-22T21:59:59.000Z')).toBe('2027-01-22');
    expect(validDayOf('2027-07-10T20:59:59.000Z')).toBe('2027-07-10');
  });

  it('reads the answer: the lines ticked, the day, the fee and the note', () => {
    const items = [
      { itemId: ITEM_A, offerId: OFFER_A },
      { itemId: ITEM_B, offerId: OFFER_B },
    ];
    const body = submitQuoteBody(
      form([
        [`include-${ITEM_A}`, 'on'],
        [`quantity-${ITEM_A}`, '10'],
        [`price-${ITEM_A}`, ' 95.50 '],
        [`quantity-${ITEM_B}`, '4'],
        [`price-${ITEM_B}`, '20'],
        ['validUntil', '2027-01-22'],
        ['deliveryFee', '0'],
        ['note', ''],
      ]),
      items,
      4,
    );
    expect(body).toEqual({
      version: 4,
      validUntil: '2027-01-22T21:59:59.000Z',
      deliveryFee: '0',
      lines: [{ itemId: ITEM_A, offerId: OFFER_A, quantity: 10, unitPrice: '95.50' }],
    });
  });

  it('leaves an empty fee out, so the usual fee applies, and sends a wrong day as typed', () => {
    const body = submitQuoteBody(
      form([
        ['validUntil', 'soon'],
        ['note', ' Fresh stock '],
      ]),
      [],
      1,
    );
    expect(body).toEqual({ version: 1, validUntil: 'soon', note: 'Fresh stock', lines: [] });
  });

  it("names the API's line fields after the form's", () => {
    const names = submitFieldNames([{ itemId: ITEM_A }, { itemId: ITEM_B }]);
    expect(names['lines.1.unitPrice']).toBe(`price-${ITEM_B}`);
    expect(names['lines.1.quantity']).toBe(`quantity-${ITEM_B}`);
    expect(names['lines.0']).toBe(`price-${ITEM_A}`);
  });

  it('prices only the items the store has an offer on', () => {
    expect(
      answerItems([
        { id: ITEM_A, offer: { offerId: OFFER_A } },
        { id: ITEM_B, offer: null },
      ]),
    ).toEqual([{ itemId: ITEM_A, offerId: OFFER_A }]);
  });
});

describe("the store's answer form", () => {
  const items = [
    { id: ITEM_A, quantity: 10, offer: { unitPrice: '100.00' } },
    { id: ITEM_B, quantity: 4, offer: { unitPrice: '20.00' } },
    { id: 'no-offer', quantity: 1, offer: null },
  ];
  const fresh = {
    revision: 0,
    lines: [],
    validUntil: null,
    deliveryFee: null,
    defaultDeliveryFee: '50.00',
    note: null,
    items,
  };

  it('first offers every item it can price at the packs asked and its own price', () => {
    expect(answerDefaults(fresh, WINTER_NOON)).toEqual({
      lines: {
        [ITEM_A]: { include: true, quantity: '10', price: '100.00' },
        [ITEM_B]: { include: true, quantity: '4', price: '20.00' },
      },
      validUntil: '2027-01-22',
      deliveryFee: '50.00',
      note: '',
    });
    expect(answerDefaults({ ...fresh, defaultDeliveryFee: null }, WINTER_NOON).deliveryFee).toBe(
      '',
    );
  });

  it('starts a revision from the prices sent', () => {
    const sent = {
      ...fresh,
      revision: 1,
      lines: [{ itemId: ITEM_A, quantity: 12, unitPrice: '90.00' }],
      validUntil: '2027-01-30T21:59:59.000Z',
      deliveryFee: '0.00',
      note: 'Fresh stock',
    };
    expect(answerDefaults(sent, WINTER_NOON)).toEqual({
      lines: {
        [ITEM_A]: { include: true, quantity: '12', price: '90.00' },
        [ITEM_B]: { include: false, quantity: '4', price: '20.00' },
      },
      validUntil: '2027-01-30',
      deliveryFee: '0.00',
      note: 'Fresh stock',
    });
  });

  it('moves a day that has passed to a week from today, and one too far to the last allowed', () => {
    const sent = { ...fresh, revision: 1, validUntil: '2027-01-10T21:59:59.000Z' };
    expect(answerDefaults(sent, WINTER_NOON).validUntil).toBe('2027-01-22');
    const far = { ...fresh, revision: 2, validUntil: '2027-03-01T21:59:59.000Z' };
    expect(answerDefaults(far, WINTER_NOON).validUntil).toBe('2027-02-13');
  });
});
