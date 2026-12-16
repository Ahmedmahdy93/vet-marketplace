import { describe, expect, it } from 'vitest';
import {
  accountPath,
  blockBody,
  buyerFilterFrom,
  buyerPath,
  buyerQuery,
  buyersHref,
  buyersPath,
  liftBody,
  MAX_BUYER_SEARCH_LENGTH,
} from '../src/lib/buyers/forms';

const ORG = '0193b0a0-1234-7abc-8def-0123456789ab';
const USER = '0193b0a0-2345-7abc-8def-0123456789ab';
const CURSOR = '0193b0a0-3456-7abc-9def-0123456789ab';

describe('buyer paths', () => {
  it('lists buyers and opens one organization or one account under /admin', () => {
    expect(buyersPath()).toBe('/admin/organizations');
    expect(buyerPath(ORG)).toBe(`/admin/organizations/${ORG}`);
    expect(accountPath(USER)).toBe(`/admin/users/${USER}`);
  });
});

describe('buyerFilterFrom', () => {
  it('keeps the known type, verification and standing, a trimmed search and a cursor', () => {
    expect(
      buyerFilterFrom({
        q: '  عيادة النور ',
        buyerType: 'clinic',
        verificationStatus: 'pending',
        status: 'blocked',
        cursor: CURSOR.toUpperCase(),
      }),
    ).toEqual({
      q: 'عيادة النور',
      buyerType: 'clinic',
      verificationStatus: 'pending',
      status: 'blocked',
      cursor: CURSOR,
    });
  });

  it('drops values the API does not know and an empty search', () => {
    expect(
      buyerFilterFrom({
        q: '   ',
        buyerType: 'hospital',
        verificationStatus: 'maybe',
        status: 'suspended',
        cursor: 'not-an-id',
      }),
    ).toEqual({});
  });

  it('cuts a long search to what the API takes and reads the first of repeated values', () => {
    const filter = buyerFilterFrom({ q: 'x'.repeat(200), buyerType: ['farm', 'clinic'] });
    expect(filter.q).toHaveLength(MAX_BUYER_SEARCH_LENGTH);
    expect(filter.buyerType).toBe('farm');
  });
});

describe('buyerQuery and buyersHref', () => {
  it('sends only what is set', () => {
    expect(buyerQuery({ q: 'farm', status: 'active' })).toEqual({ q: 'farm', status: 'active' });
    expect(buyerQuery({})).toEqual({});
  });

  it('links the list with its filters and the next page', () => {
    expect(buyersHref({})).toBe('/admin/organizations');
    expect(buyersHref({ buyerType: 'pet_shop', q: 'النور' }, CURSOR)).toBe(
      `/admin/organizations?buyerType=pet_shop&q=${encodeURIComponent('النور')}&cursor=${CURSOR}`,
    );
  });
});

describe('blockBody and liftBody', () => {
  it('sends the trimmed reason with the version read', () => {
    expect(blockBody(4, '  unpaid invoices \n')).toEqual({ version: 4, reason: 'unpaid invoices' });
  });

  it('leaves an empty reason out when lifting a block or reinstating', () => {
    expect(liftBody(5, '  ')).toEqual({ version: 5 });
    expect(liftBody(5, ' paid up ')).toEqual({ version: 5, reason: 'paid up' });
  });
});
