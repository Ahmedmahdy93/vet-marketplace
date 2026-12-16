import { describe, expect, it } from 'vitest';
import {
  claimQuery,
  decisionBody,
  deskClaimFilterFrom,
  deskClaimPath,
  deskClaimPhotoPath,
  deskClaimsHref,
  deskClaimsPath,
} from '../src/lib/claims/forms';
import {
  deskQuoteFilterFrom,
  deskQuotePath,
  deskQuoteQuery,
  deskQuotesHref,
  deskQuotesPath,
} from '../src/lib/quotes/forms';

const ORG = '0193b0a0-1234-7abc-8def-0123456789ab';
const SELLER = '0193b0a0-2345-7abc-8def-0123456789ab';
const CLAIM = '0193b0a0-6789-7abc-9def-0123456789ab';
const PHOTO = '0193b0a0-789a-7abc-9def-0123456789ab';
const REQUEST = '0193b0a0-89ab-7abc-9def-0123456789ab';
const CURSOR = '0193b0a0-9abc-7abc-8def-0123456789ab';

describe('the claims desk', () => {
  it('lives under /admin, with photos under each claim', () => {
    expect(deskClaimsPath()).toBe('/admin/claims');
    expect(deskClaimPath(CLAIM)).toBe(`/admin/claims/${CLAIM}`);
    expect(deskClaimPhotoPath(CLAIM, PHOTO)).toBe(`/admin/claims/${CLAIM}/photos/${PHOTO}`);
  });

  it('reads the status, the unanswered claims, a store, a buyer and the cursor', () => {
    expect(
      deskClaimFilterFrom({
        status: 'disputed',
        unanswered: 'true',
        sellerId: SELLER.toUpperCase(),
        organizationId: ORG,
        cursor: CURSOR,
      }),
    ).toEqual({
      status: 'disputed',
      unanswered: 'true',
      sellerId: SELLER,
      organizationId: ORG,
      cursor: CURSOR,
    });
  });

  it('drops what the API would refuse', () => {
    expect(
      deskClaimFilterFrom({ status: 'lost', unanswered: '1', sellerId: 'x', organizationId: 'y' }),
    ).toEqual({});
  });

  it('links a narrowed list and asks the API for the same', () => {
    expect(deskClaimsHref({ sellerId: SELLER })).toBe(`/admin/claims?sellerId=${SELLER}`);
    expect(deskClaimsHref({ unanswered: 'true' }, CURSOR)).toBe(
      `/admin/claims?unanswered=true&cursor=${CURSOR}`,
    );
    expect(claimQuery({ status: 'open', organizationId: ORG })).toEqual({
      status: 'open',
      organizationId: ORG,
    });
  });
});

describe('decisionBody', () => {
  it('sends a refund with its amount and the note', () => {
    expect(
      decisionBody(
        { resolution: 'refund', refundAmount: ' 240.00 ', note: ' Pack was broken ' },
        4,
      ),
    ).toEqual({
      version: 4,
      resolution: 'refund',
      refundAmount: '240.00',
      note: 'Pack was broken',
    });
  });

  it('sends a replacement or a refusal without an amount', () => {
    expect(
      decisionBody({ resolution: 'replace', refundAmount: '10', note: 'Send two' }, 2),
    ).toEqual({
      version: 2,
      resolution: 'replace',
      note: 'Send two',
    });
    expect(decisionBody({ resolution: 'rejected', note: '' }, 2)).toEqual({
      version: 2,
      resolution: 'rejected',
      note: '',
    });
  });

  it('answers nothing without a resolution', () => {
    expect(decisionBody({ note: 'x' }, 1)).toBeUndefined();
    expect(decisionBody({ resolution: 'maybe', note: 'x' }, 1)).toBeUndefined();
  });
});

describe('the quotes desk', () => {
  it('lives under /admin', () => {
    expect(deskQuotesPath()).toBe('/admin/quotes');
    expect(deskQuotePath(REQUEST)).toBe(`/admin/quotes/${REQUEST}`);
  });

  it('reads the status, a buyer, a store asked and the cursor', () => {
    expect(
      deskQuoteFilterFrom({
        status: 'open',
        organizationId: ORG.toUpperCase(),
        sellerId: SELLER,
        cursor: CURSOR,
      }),
    ).toEqual({ status: 'open', organizationId: ORG, sellerId: SELLER, cursor: CURSOR });
    expect(deskQuoteFilterFrom({ status: 'expired', sellerId: 'x' })).toEqual({});
  });

  it('links a narrowed list and asks the API for the same', () => {
    expect(deskQuotesHref({ organizationId: ORG })).toBe(`/admin/quotes?organizationId=${ORG}`);
    expect(deskQuotesHref({ status: 'closed' }, CURSOR)).toBe(
      `/admin/quotes?status=closed&cursor=${CURSOR}`,
    );
    expect(deskQuoteQuery({ status: 'open', sellerId: SELLER })).toEqual({
      status: 'open',
      sellerId: SELLER,
    });
  });
});
