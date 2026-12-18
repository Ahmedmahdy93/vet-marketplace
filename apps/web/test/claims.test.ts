import { describe, expect, it } from 'vitest';
import {
  answerBody,
  buyerClaimPhotoPath,
  claimablePacks,
  claimFilterFrom,
  claimInProgress,
  claimPath,
  claimQuery,
  claimsHref,
  claimsPath,
  lineIdFrom,
  myClaimPath,
  myClaimPhotoPath,
  myClaimsHref,
  myClaimsPath,
  newClaimHref,
  newClaimPath,
  openClaimBody,
  openClaimFieldNames,
} from '../src/lib/claims/forms';

const ORG = '0193b0a0-1234-7abc-8def-0123456789ab';
const SELLER = '0193b0a0-2345-7abc-8def-0123456789ab';
const ORDER = '0193b0a0-3456-7abc-8def-0123456789ab';
const LINE = '0193b0a0-4567-7abc-8def-0123456789ab';
const OTHER_LINE = '0193b0a0-5678-7abc-8def-0123456789ab';
const CLOSED_AT = '2027-01-20T10:00:00.000Z';
const CLAIM = '0193b0a0-6789-7abc-9def-0123456789ab';
const PHOTO = '0193b0a0-789a-7abc-9def-0123456789ab';

describe('claim paths', () => {
  it('name the buyer and store pages', () => {
    expect(claimsPath(ORG)).toBe(`/organizations/${ORG}/claims`);
    expect(claimPath(ORG, CLAIM)).toBe(`/organizations/${ORG}/claims/${CLAIM}`);
    expect(buyerClaimPhotoPath(ORG, CLAIM, PHOTO)).toBe(
      `/organizations/${ORG}/claims/${CLAIM}/photos/${PHOTO}`,
    );
    expect(myClaimsPath(SELLER)).toBe(`/seller/${SELLER}/claims`);
    expect(myClaimPath(SELLER, CLAIM)).toBe(`/seller/${SELLER}/claims/${CLAIM}`);
    expect(myClaimPhotoPath(SELLER, CLAIM, PHOTO)).toBe(
      `/seller/${SELLER}/claims/${CLAIM}/photos/${PHOTO}`,
    );
  });

  it("open a claim from an order's line", () => {
    expect(newClaimPath(ORG, ORDER)).toBe(`/organizations/${ORG}/orders/${ORDER}/claims/new`);
    expect(newClaimHref(ORG, ORDER, LINE)).toBe(
      `/organizations/${ORG}/orders/${ORDER}/claims/new?lineId=${LINE}`,
    );
    expect(lineIdFrom({ lineId: LINE.toUpperCase() })).toBe(LINE);
    expect(lineIdFrom({ lineId: '1' })).toBeUndefined();
  });
});

describe('claim lists', () => {
  it('read the filter, dropping what the API would refuse', () => {
    expect(
      claimFilterFrom({ status: 'disputed', orderId: ORDER.toUpperCase(), cursor: CLAIM }),
    ).toEqual({ status: 'disputed', orderId: ORDER, cursor: CLAIM });
    expect(claimFilterFrom({ status: 'lost', orderId: '42', cursor: '' })).toEqual({});
  });

  it('link pages and ask the API for only what is set', () => {
    expect(claimsHref(ORG, { orderId: ORDER }, CLAIM)).toBe(
      `/organizations/${ORG}/claims?orderId=${ORDER}&cursor=${CLAIM}`,
    );
    expect(myClaimsHref(SELLER, { status: 'open', orderId: ORDER })).toBe(
      `/seller/${SELLER}/claims?status=open`,
    );
    expect(claimQuery({ status: 'open', orderId: ORDER })).toEqual({
      status: 'open',
      orderId: ORDER,
    });
    expect(claimQuery({})).toEqual({});
  });
});

describe('opening a claim', () => {
  it('reads the form: the kind, the packs, the words and each photo once', () => {
    expect(
      openClaimBody(LINE, { kind: 'expired', quantity: '3', description: '  Expired in March  ' }, [
        'claim-photos/a.jpg',
        'claim-photos/b.jpg',
        'claim-photos/a.jpg',
      ]),
    ).toEqual({
      orderLineId: LINE,
      kind: 'expired',
      quantity: 3,
      description: 'Expired in March',
      photos: ['claim-photos/a.jpg', 'claim-photos/b.jpg'],
    });
  });

  it('sends wrong packs as 0 so the API names the field, and a defect by default', () => {
    expect(openClaimBody(LINE, { kind: 'broken', quantity: '1.5' }, [])).toEqual({
      orderLineId: LINE,
      kind: 'defective',
      quantity: 0,
      description: '',
      photos: [],
    });
  });

  it('puts every photo error on the one photo field', () => {
    expect(openClaimFieldNames(['a', 'b'])).toEqual({ 'photos.0': 'photos', 'photos.1': 'photos' });
  });
});

describe('packs a new claim may name', () => {
  const claim = (
    quantity: number,
    status: 'open' | 'resolved' | 'disputed' | 'closed' | 'withdrawn',
    resolution: 'refund' | 'replace' | 'rejected' | null = null,
    orderLineId = LINE,
    // A claim reads closed once its answer stands; it is recorded closed when the job comes by.
    closedAt: string | null = status === 'closed' || status === 'withdrawn' ? CLOSED_AT : null,
  ) => ({ orderLineId, quantity, status, resolution, closedAt });

  it('are those bought less those of claims in progress or that gave something', () => {
    expect(claimablePacks(10, [], LINE)).toBe(10);
    expect(
      claimablePacks(
        10,
        [
          claim(2, 'closed', 'refund'),
          claim(3, 'resolved', 'replace'),
          claim(4, 'open', null, OTHER_LINE),
        ],
        LINE,
      ),
    ).toBe(5);
  });

  it('come back when a claim is withdrawn or its refusal stands', () => {
    expect(claimablePacks(10, [claim(6, 'withdrawn'), claim(4, 'closed', 'rejected')], LINE)).toBe(
      10,
    );
    // A refusal the buyer still disputes holds its packs.
    expect(claimablePacks(10, [claim(4, 'disputed', 'rejected')], LINE)).toBe(6);
    expect(claimablePacks(3, [claim(5, 'closed', 'refund')], LINE)).toBe(0);
  });

  it('wait while another claim on the line is in progress', () => {
    expect(claimInProgress([claim(1, 'resolved', 'refund')], LINE)).toBe(true);
    expect(claimInProgress([claim(1, 'disputed', 'rejected')], LINE)).toBe(true);
    expect(claimInProgress([claim(1, 'open', null, OTHER_LINE)], LINE)).toBe(false);
    expect(claimInProgress([claim(1, 'closed', 'refund'), claim(1, 'withdrawn')], LINE)).toBe(
      false,
    );
  });

  it('wait for an answer that stood until the job records it closed, as the API does', () => {
    const standing = claim(4, 'closed', 'rejected', LINE, null);
    expect(claimInProgress([standing], LINE)).toBe(true);
    expect(claimablePacks(10, [standing], LINE)).toBe(6);
    expect(claimInProgress([{ ...standing, closedAt: CLOSED_AT }], LINE)).toBe(false);
    expect(claimablePacks(10, [{ ...standing, closedAt: CLOSED_AT }], LINE)).toBe(10);
  });
});

describe("the store's answer", () => {
  it('carries the amount of a refund and its note when there is one', () => {
    expect(answerBody({ resolution: 'refund', refundAmount: ' 120.50 ', note: ' ' }, 2)).toEqual({
      version: 2,
      resolution: 'refund',
      refundAmount: '120.50',
    });
    expect(answerBody({ resolution: 'replace', note: 'Courier on Sunday' }, 2)).toEqual({
      version: 2,
      resolution: 'replace',
      note: 'Courier on Sunday',
    });
  });

  it('always carries the note of a refusal, so the API asks for an empty one', () => {
    expect(answerBody({ resolution: 'rejected', refundAmount: '10' }, 5)).toEqual({
      version: 5,
      resolution: 'rejected',
      note: '',
    });
  });

  it('is nothing without a resolution', () => {
    expect(answerBody({}, 1)).toBeUndefined();
    expect(answerBody({ resolution: 'apologise' }, 1)).toBeUndefined();
  });
});
