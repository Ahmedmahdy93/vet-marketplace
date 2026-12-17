import { describe, expect, it } from 'vitest';
import {
  commandBody,
  createOfferBody,
  createSellerBody,
  offerCommandsFor,
  offerFilterFrom,
  offersHref,
  scoreBody,
  sellerCommandsFor,
  sellerFilterFrom,
  sellerOffersExportHref,
  sellerOffersHref,
  sellersHref,
  stockBody,
  stopWordsBody,
  synonymsBody,
  tiersFrom,
  updateOfferBody,
  updateSellerBody,
  wordsFrom,
  wordsText,
  zonesBody,
  zonesFrom,
} from '../src/lib/sellers/forms';

const SELLER = '0193b0a0-1234-7abc-8def-0123456789ab';
const PRODUCT = '0193b0a0-5678-7abc-9def-0123456789ab';

const form = (entries: Record<string, string>): FormData => {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.set(key, value);
  return data;
};

describe('seller commands', () => {
  it('offers the commands the status allows, in the form order', () => {
    expect(sellerCommandsFor('pending')).toEqual(['approve', 'close']);
    expect(sellerCommandsFor('active')).toEqual(['suspend', 'close']);
    expect(sellerCommandsFor('suspended')).toEqual(['reinstate', 'close']);
    expect(sellerCommandsFor('closed')).toEqual([]);
  });

  it('sends the version and the reason only when one was typed', () => {
    expect(commandBody({ command: 'suspend', reason: '  unpaid settlement ' }, 4)).toEqual({
      version: 4,
      reason: 'unpaid settlement',
    });
    expect(commandBody({ command: 'approve', reason: '  ' }, 1)).toEqual({ version: 1 });
  });
});

describe('seller profile bodies', () => {
  const typed = {
    name: ' Nile Vet ',
    legalName: 'Nile Vet Supplies LLC',
    commercialRegisterNumber: '12345',
    taxNumber: '123-456-789',
    vatRegisteredFrom: '',
    regionCode: 'EG-C',
    city: 'Cairo',
    addressLine: '1 Nile St',
    about: '',
    minOrderValue: '',
  };

  it('clears empty optional fields and defaults the minimum order to none', () => {
    expect(createSellerBody(typed, true)).toEqual({
      name: 'Nile Vet',
      legalName: 'Nile Vet Supplies LLC',
      commercialRegisterNumber: '12345',
      taxNumber: '123-456-789',
      vatRegisteredFrom: null,
      regionCode: 'EG-C',
      city: 'Cairo',
      addressLine: '1 Nile St',
      about: null,
      minOrderValue: '0',
      isPlatform: true,
    });
  });

  it('keeps the amount as the decimal string typed and carries the version', () => {
    const body = updateSellerBody(
      { ...typed, minOrderValue: '500.50', about: 'منذ 1990', vatRegisteredFrom: '2024-01-01' },
      7,
    );
    expect(body.version).toBe(7);
    expect(body.minOrderValue).toBe('500.50');
    expect(body.about).toBe('منذ 1990');
    expect(body.vatRegisteredFrom).toBe('2024-01-01');
  });

  it('turns the score into a whole number and anything else into NaN for the API to refuse', () => {
    expect(scoreBody(' 75 ', 2)).toEqual({ version: 2, score: 75 });
    expect(scoreBody('7.5', 2).score).toBeNaN();
    expect(scoreBody(undefined, 2).score).toBeNaN();
  });
});

describe('delivery zones', () => {
  it('reads the rows by position until the first missing one', () => {
    expect(
      zonesFrom(
        form({
          'zones.0.regionCode': 'EG-C',
          'zones.0.mode': 'self',
          'zones.0.fee': ' 0 ',
          'zones.1.regionCode': ' EG-GZ ',
          'zones.1.mode': 'courier',
          'zones.1.fee': '25.00',
          'zones.3.regionCode': 'EG-ALX',
        }),
      ),
    ).toEqual([
      { regionCode: 'EG-C', mode: 'self', fee: '0' },
      { regionCode: 'EG-GZ', mode: 'courier', fee: '25.00' },
    ]);
  });

  it('sends the whole list with a free fee when none was typed and courier for a tampered mode', () => {
    expect(
      zonesBody(
        [
          { regionCode: 'EG-C', mode: 'self', fee: '' },
          { regionCode: 'EG-GZ', mode: 'drone', fee: '25' },
        ],
        3,
      ),
    ).toEqual({
      version: 3,
      zones: [
        { regionCode: 'EG-C', mode: 'self', fee: '0' },
        { regionCode: 'EG-GZ', mode: 'courier', fee: '25' },
      ],
    });
  });
});

describe('seller list filters', () => {
  it('keeps only values the API accepts', () => {
    expect(
      sellerFilterFrom({ status: 'active', q: ' nile ', cursor: SELLER.toUpperCase() }),
    ).toEqual({ status: 'active', q: 'nile', cursor: SELLER });
    expect(sellerFilterFrom({ status: 'deleted', q: '', cursor: 'nope' })).toEqual({});
    expect(sellerFilterFrom({ status: ['pending', 'active'] })).toEqual({ status: 'pending' });
  });

  it('builds the list address with the filters and the next page', () => {
    expect(sellersHref({})).toBe('/admin/sellers');
    expect(sellersHref({ status: 'pending', q: 'nile' }, SELLER)).toBe(
      `/admin/sellers?status=pending&q=nile&cursor=${SELLER}`,
    );
  });
});

describe('offers', () => {
  it('offers the commands the status allows', () => {
    expect(offerCommandsFor('active')).toEqual(['pause', 'withdraw']);
    expect(offerCommandsFor('paused')).toEqual(['resume', 'withdraw']);
    expect(offerCommandsFor('withdrawn')).toEqual([]);
  });

  it('reads the tier rows by position', () => {
    expect(
      tiersFrom(
        form({
          'priceTiers.0.minQuantity': ' 10 ',
          'priceTiers.0.unitPrice': '140.00',
          'priceTiers.1.minQuantity': '50',
          'priceTiers.1.unitPrice': ' 130 ',
        }),
      ),
    ).toEqual([
      { minQuantity: '10', unitPrice: '140.00' },
      { minQuantity: '50', unitPrice: '130' },
    ]);
    expect(tiersFrom(form({}))).toEqual([]);
  });

  it('builds the create body with counts as numbers, prices as strings and empty fields cleared', () => {
    expect(
      createOfferBody({
        productId: ` ${PRODUCT} `,
        unitPrice: ' 150.00 ',
        minOrderQuantity: '',
        leadTimeDays: '2',
        expiryFrom: '',
        expiryTo: '2027-06-30',
        note: ' ',
        lowStockThreshold: '5',
        onHand: '120',
        priceTiers: [{ minQuantity: '10', unitPrice: '140' }],
      }),
    ).toEqual({
      productId: PRODUCT,
      unitPrice: '150.00',
      priceTiers: [{ minQuantity: 10, unitPrice: '140' }],
      minOrderQuantity: 1,
      leadTimeDays: 2,
      expiryFrom: null,
      expiryTo: '2027-06-30',
      note: null,
      lowStockThreshold: 5,
      onHand: 120,
    });
  });

  it('builds the update body without the product or the stock, with the version', () => {
    const body = updateOfferBody({ unitPrice: '99.90', priceTiers: [], onHand: '7' }, 5);
    expect(body).toEqual({
      version: 5,
      unitPrice: '99.90',
      priceTiers: [],
      minOrderQuantity: 1,
      leadTimeDays: 0,
      expiryFrom: null,
      expiryTo: null,
      note: null,
      lowStockThreshold: 0,
    });
    expect(body).not.toHaveProperty('onHand');
  });

  it('turns a tier quantity that is not a whole number into NaN for the API to refuse', () => {
    const body = createOfferBody({ priceTiers: [{ minQuantity: 'ten', unitPrice: '1' }] });
    expect(body.priceTiers[0]?.minQuantity).toBeNaN();
  });

  it('sends the count and the one the form was rendered with', () => {
    expect(stockBody({ onHand: ' 90 ', seen: '120' })).toEqual({ onHand: 90, seen: 120 });
    expect(stockBody({ onHand: '-1', seen: '120' }).onHand).toBeNaN();
  });

  it('keeps only the filter values the API accepts', () => {
    expect(
      offerFilterFrom({ status: 'paused', productId: PRODUCT, sellerId: SELLER, cursor: 'x' }),
    ).toEqual({ status: 'paused', productId: PRODUCT, sellerId: SELLER });
    expect(offerFilterFrom({ status: 'sold', productId: 'nope' })).toEqual({});
  });

  it('builds the addresses of a seller’s offers and of all offers', () => {
    expect(sellerOffersHref(SELLER, { status: 'active', sellerId: SELLER })).toBe(
      `/admin/sellers/${SELLER}/offers?status=active`,
    );
    expect(offersHref({ sellerId: SELLER }, PRODUCT)).toBe(
      `/admin/offers?sellerId=${SELLER}&cursor=${PRODUCT}`,
    );
  });

  it('links a seller’s offers file for administrators', () => {
    expect(sellerOffersExportHref(SELLER)).toBe(`/admin/sellers/${SELLER}/offers/export`);
    expect(sellerOffersExportHref(SELLER, { status: 'paused' })).toBe(
      `/admin/sellers/${SELLER}/offers/export?status=paused`,
    );
    expect(sellerOffersExportHref(SELLER, { template: true })).toBe(
      `/admin/sellers/${SELLER}/offers/export?template=true`,
    );
    expect(sellerOffersExportHref(SELLER, { status: undefined, template: false })).toBe(
      `/admin/sellers/${SELLER}/offers/export`,
    );
  });
});

describe('search lexicon', () => {
  it('splits on lines and commas of both scripts, drops blanks and repeats', () => {
    expect(wordsFrom('من\nعلى، في,  the ;من\n\n  ')).toEqual(['من', 'على', 'في', 'the']);
  });

  it('shows one word per line', () => {
    expect(wordsText([{ word: 'قطة' }, { word: 'قطط' }])).toBe('قطة\nقطط');
  });

  it('builds the stop-word and synonym bodies', () => {
    expect(stopWordsBody(undefined)).toEqual({ words: [] });
    expect(synonymsBody(' ar ', 'قطة، قطط')).toEqual({ language: 'ar', words: ['قطة', 'قطط'] });
  });
});
