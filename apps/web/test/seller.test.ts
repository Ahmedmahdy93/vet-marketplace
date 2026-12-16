import { describe, expect, it } from 'vitest';
import {
  applySellerBody,
  canListOffers,
  canManage,
  categoryChoices,
  categoryName,
  isRequestStatus,
  latestReason,
  myOffersExportHref,
  myOffersHref,
  myInvoicePath,
  myOrderPath,
  myPaymentsPath,
  myProofPath,
  myRequestsHref,
  myStatementPath,
  newOfferHref,
  nextSteps,
  offerExportParams,
  photoKeysFrom,
  productChoice,
  requestBody,
  requestFilterFrom,
  SELLER_AREA_SECTIONS,
  sellerAreaEntry,
  sellerAreaPath,
  zoneNames,
} from '../src/lib/seller/forms';

const SELLER = '0193b0a0-1234-7abc-8def-0123456789ab';
const OTHER = '0193b0a0-5678-7abc-9def-0123456789ab';

const change = (
  fromStatus: 'pending' | 'active' | 'suspended',
  toStatus: 'active' | 'suspended' | 'closed',
  reason: string | null,
) => ({
  fromStatus,
  toStatus,
  source: 'staff' as const,
  reason,
  at: '2026-12-15T10:00:00.000Z',
});

describe('seller dashboard paths', () => {
  it('names the store and its sections', () => {
    expect(sellerAreaPath(SELLER)).toBe(`/seller/${SELLER}`);
    expect(sellerAreaPath(SELLER, SELLER_AREA_SECTIONS.zones)).toBe(
      `/seller/${SELLER}/delivery-zones`,
    );
    expect(SELLER_AREA_SECTIONS.overview).toBe('');
    expect(Object.keys(SELLER_AREA_SECTIONS)).toEqual([
      'overview',
      'orders',
      'payments',
      'quotes',
      'claims',
      'offers',
      'requests',
      'statements',
      'reports',
      'profile',
      'zones',
      'team',
    ]);
    expect(myOrderPath(SELLER, OTHER)).toBe(`/seller/${SELLER}/orders/${OTHER}`);
    expect(myInvoicePath(SELLER, OTHER)).toBe(`/seller/${SELLER}/orders/${OTHER}/invoice`);
    expect(myProofPath(SELLER, OTHER, SELLER)).toBe(
      `/seller/${SELLER}/orders/${OTHER}/proofs/${SELLER}`,
    );
    expect(myPaymentsPath(SELLER)).toBe(`/seller/${SELLER}/payments`);
    expect(myStatementPath(SELLER, OTHER)).toBe(`/seller/${SELLER}/statements/${OTHER}`);
  });

  it('sends a person with one store straight to it, and the others to the choice', () => {
    expect(sellerAreaEntry([{ id: SELLER }])).toBe(`/seller/${SELLER}`);
    expect(sellerAreaEntry([])).toBeUndefined();
    expect(sellerAreaEntry([{ id: SELLER }, { id: OTHER }])).toBeUndefined();
  });
});

describe('applySellerBody', () => {
  it('sends the profile fields and no platform flag', () => {
    const body = applySellerBody({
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
    });
    expect(body).toEqual({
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
    });
    expect(body).not.toHaveProperty('isPlatform');
  });
});

describe('latestReason', () => {
  it('finds the reason of the last change into the current status', () => {
    const changes = [
      change('pending', 'active', null),
      change('active', 'suspended', 'Unpaid statement'),
      change('suspended', 'active', null),
      change('active', 'suspended', 'Late deliveries'),
    ];
    expect(latestReason('suspended', changes)).toBe('Late deliveries');
    expect(latestReason('active', changes)).toBeNull();
    expect(latestReason('pending', changes)).toBeNull();
    expect(latestReason('closed', [])).toBeNull();
  });
});

describe('canManage and canListOffers', () => {
  it('lets owners of an open store change it', () => {
    expect(canManage({ role: 'owner', status: 'pending' })).toBe(true);
    expect(canManage({ role: 'owner', status: 'suspended' })).toBe(true);
    expect(canManage({ role: 'owner', status: 'closed' })).toBe(false);
    expect(canManage({ role: 'member', status: 'active' })).toBe(false);
    expect(canManage({ role: null, status: 'active' })).toBe(false);
  });

  it('lets only an active store list a product', () => {
    expect(canListOffers({ status: 'active' })).toBe(true);
    expect(canListOffers({ status: 'pending' })).toBe(false);
    expect(canListOffers({ status: 'suspended' })).toBe(false);
  });
});

describe('nextSteps', () => {
  const zone = { regionCode: 'EG-C', mode: 'courier' as const, fee: '0.00' };

  it('asks for delivery zones, a first offer and a team until they exist', () => {
    expect(nextSteps({ id: SELLER, status: 'pending', deliveryZones: [] }, 1, false)).toEqual([
      { key: 'zones', done: false, href: `/seller/${SELLER}/delivery-zones` },
      { key: 'offers', done: false, href: `/seller/${SELLER}/offers` },
      { key: 'team', done: false, href: `/seller/${SELLER}/team` },
    ]);
    expect(nextSteps({ id: SELLER, status: 'active', deliveryZones: [zone] }, 2, true)).toEqual([
      { key: 'zones', done: true, href: `/seller/${SELLER}/delivery-zones` },
      { key: 'offers', done: true, href: `/seller/${SELLER}/offers` },
      { key: 'team', done: true, href: `/seller/${SELLER}/team` },
    ]);
  });

  it('has nothing left for a closed store', () => {
    expect(nextSteps({ id: SELLER, status: 'closed', deliveryZones: [] }, 1, true)).toEqual([]);
  });
});

describe('zoneNames', () => {
  it('names the served governorates in the order of the regions list', () => {
    const regions = [
      { code: 'EG-ALX', name: 'Alexandria' },
      { code: 'EG-C', name: 'Cairo' },
      { code: 'EG-GZ', name: 'Giza' },
    ];
    const zones = [
      { regionCode: 'EG-GZ', mode: 'self' as const, fee: '0.00' },
      { regionCode: 'EG-ALX', mode: 'courier' as const, fee: '30.00' },
      { regionCode: 'EG-XX', mode: 'courier' as const, fee: '0.00' },
    ];
    expect(zoneNames(zones, regions)).toEqual(['Alexandria', 'Giza']);
    expect(zoneNames([], regions)).toEqual([]);
  });
});

describe('offer links', () => {
  it('builds the list, the new-offer page and the file links', () => {
    expect(myOffersHref(SELLER, {})).toBe(`/seller/${SELLER}/offers`);
    expect(myOffersHref(SELLER, { status: 'paused' }, OTHER)).toBe(
      `/seller/${SELLER}/offers?status=paused&cursor=${OTHER}`,
    );
    expect(newOfferHref(SELLER)).toBe(`/seller/${SELLER}/offers/new`);
    expect(newOfferHref(SELLER, OTHER)).toBe(`/seller/${SELLER}/offers/new?productId=${OTHER}`);
    expect(myOffersExportHref(SELLER)).toBe(`/seller/${SELLER}/offers/export`);
    expect(myOffersExportHref(SELLER, { status: 'active', template: true })).toBe(
      `/seller/${SELLER}/offers/export?status=active&template=true`,
    );
    expect(myOffersExportHref(SELLER, { template: false })).toBe(`/seller/${SELLER}/offers/export`);
  });

  it('passes the API only the export parameters it knows', () => {
    expect(offerExportParams(new URLSearchParams('status=active&template=true&lang=en'))).toEqual({
      status: 'active',
      template: 'true',
    });
    expect(offerExportParams(new URLSearchParams('status=bogus&template=1'))).toEqual({});
    expect(offerExportParams(new URLSearchParams(''))).toEqual({});
  });
});

describe('productChoice', () => {
  it('captions a product with its brand and pack when it has them', () => {
    expect(
      productChoice({
        id: OTHER,
        name: 'Amoxivet 500',
        brand: { name: 'Acme' },
        pack: { quantity: 10, unitName: 'vials' },
      }),
    ).toEqual({ id: OTHER, name: 'Amoxivet 500', caption: 'Acme · 10 vials' });
    expect(
      productChoice({ id: OTHER, name: 'Amoxivet 500', brand: { name: 'Acme' }, pack: null }),
    ).toEqual({ id: OTHER, name: 'Amoxivet 500', caption: 'Acme' });
    expect(productChoice({ id: OTHER, name: 'Amoxivet 500', brand: null, pack: null })).toEqual({
      id: OTHER,
      name: 'Amoxivet 500',
      caption: null,
    });
  });
});

describe('product request lists', () => {
  it('reads the status and the cursor from the address, dropping what it does not know', () => {
    expect(requestFilterFrom({ status: 'open', cursor: OTHER })).toEqual({
      status: 'open',
      cursor: OTHER,
    });
    expect(requestFilterFrom({ status: ['rejected', 'open'], cursor: 'nope' })).toEqual({
      status: 'rejected',
    });
    expect(requestFilterFrom({ status: 'bogus' })).toEqual({});
    expect(requestFilterFrom({})).toEqual({});
    expect(isRequestStatus('withdrawn')).toBe(true);
    expect(isRequestStatus('deleted')).toBe(false);
  });

  it('links the list with its filter and the next page', () => {
    expect(myRequestsHref(SELLER, {})).toBe(`/seller/${SELLER}/requests`);
    expect(myRequestsHref(SELLER, { status: 'rejected' }, OTHER)).toBe(
      `/seller/${SELLER}/requests?status=rejected&cursor=${OTHER}`,
    );
  });
});

describe('product request form', () => {
  it('sends the name, the optional fields as null when empty and the photo keys', () => {
    expect(
      requestBody({ productName: ' Amoxivet 500 ', brandText: ' ', barcode: ' 6221000000012 ' }, [
        'product-images/a.jpg',
      ]),
    ).toEqual({
      productName: 'Amoxivet 500',
      brandText: null,
      barcode: '6221000000012',
      packText: null,
      categoryId: null,
      details: null,
      imageKeys: ['product-images/a.jpg'],
    });
  });

  it('collects every photo key the browser put in the form', () => {
    const formData = new FormData();
    formData.append('imageKeys', ' product-images/a.jpg ');
    formData.append('imageKeys', '');
    formData.append('imageKeys', 'product-images/b.jpg');
    formData.append('productName', 'Amoxivet 500');
    expect(photoKeysFrom(formData)).toEqual(['product-images/a.jpg', 'product-images/b.jpg']);
    expect(photoKeysFrom(new FormData())).toEqual([]);
  });
});

describe('category choices', () => {
  // The public tree carries more than the form needs (slugs, grandchildren).
  const publicTree = [
    {
      id: SELLER,
      name: 'Medicines',
      slug: 'medicines',
      children: [{ id: OTHER, name: 'Antibiotics', slug: 'antibiotics', children: [] }],
    },
    {
      id: '0193b0a0-0000-7abc-8def-0123456789ab',
      name: 'Equipment',
      slug: 'equipment',
      children: [],
    },
  ];
  const tree = categoryChoices(publicTree);

  it('keeps the ids and names of the groups and their children', () => {
    expect(tree).toEqual([
      { id: SELLER, name: 'Medicines', children: [{ id: OTHER, name: 'Antibiotics' }] },
      { id: '0193b0a0-0000-7abc-8def-0123456789ab', name: 'Equipment', children: [] },
    ]);
  });

  it('names a category anywhere in the tree', () => {
    expect(categoryName(tree, SELLER)).toBe('Medicines');
    expect(categoryName(tree, OTHER)).toBe('Antibiotics');
    expect(categoryName(tree, '0193b0a0-ffff-7abc-8def-0123456789ab')).toBeUndefined();
    expect(categoryName(tree, null)).toBeUndefined();
  });
});
