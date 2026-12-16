import { Money, Percent } from '@vet/money';
import { describe, expect, it } from 'vitest';
import {
  actionsFor,
  type Claim,
  claimableQuantity,
  claimWindowEnd,
  disputeByFrom,
  effectiveStatus,
  refundCeiling,
  refundRefusal,
  stepAudit,
  stepRefusal,
} from './claim.js';

const openedAt = new Date('2027-01-14T09:00:00Z');

function claim(overrides: Partial<Claim> = {}): Claim {
  return {
    id: '0193a5c0-1111-7aaa-8bbb-000000000001',
    number: '1001',
    organizationId: '0193a5c0-1111-7aaa-8bbb-000000000002',
    organizationName: 'Maadi Vet Clinic',
    openedBy: '0193a5c0-1111-7aaa-8bbb-000000000003',
    sellerId: '0193a5c0-1111-7aaa-8bbb-000000000004',
    sellerName: 'Nile Vet',
    sellerIsPlatform: false,
    orderId: '0193a5c0-1111-7aaa-8bbb-000000000005',
    orderNumber: '1042-1',
    orderLineId: '0193a5c0-1111-7aaa-8bbb-000000000006',
    productId: '0193a5c0-1111-7aaa-8bbb-000000000007',
    unitPrice: Money.of('120.50'),
    commissionPercent: Percent.of('5'),
    kind: 'expired',
    quantity: 2,
    description: 'Both packs expired last month',
    descriptionLanguage: 'en',
    status: 'open',
    resolution: null,
    refundAmount: null,
    resolutionNote: null,
    resolutionNoteLanguage: null,
    resolvedByKind: null,
    resolvedBy: null,
    resolvedAt: null,
    disputeReason: null,
    disputeReasonLanguage: null,
    disputedAt: null,
    answerBy: new Date('2027-01-17T09:00:00Z'),
    disputeBy: null,
    closedAt: null,
    version: 1,
    createdAt: openedAt,
    updatedAt: openedAt,
    ...overrides,
  };
}

const answered = {
  status: 'resolved',
  resolution: 'rejected',
  resolutionNote: 'Stored in the sun',
  resolvedByKind: 'seller',
  resolvedBy: '0193a5c0-1111-7aaa-8bbb-000000000008',
  resolvedAt: new Date('2027-01-15T09:00:00Z'),
  disputeBy: disputeByFrom(new Date('2027-01-15T09:00:00Z')),
} as const satisfies Partial<Claim>;

describe('claims', () => {
  it('opens within the claim window from the delivery', () => {
    expect(claimWindowEnd(new Date('2027-01-10T08:00:00Z'), 7).toISOString()).toBe(
      '2027-01-17T08:00:00.000Z',
    );
  });

  it('counts the packs a line still has to claim', () => {
    expect(claimableQuantity(10, [])).toBe(10);
    expect(
      claimableQuantity(10, [
        claim({ quantity: 3, status: 'withdrawn', closedAt: openedAt }),
        claim({ quantity: 4, status: 'closed', resolution: 'rejected', closedAt: openedAt }),
        claim({ quantity: 2, status: 'closed', resolution: 'refund', closedAt: openedAt }),
        claim({ quantity: 5, ...answered }),
      ]),
    ).toBe(3);
    expect(claimableQuantity(2, [claim({ quantity: 3, status: 'disputed' })])).toBe(0);
  });

  it('reads an answer whose dispute time passed as closed', () => {
    const resolved = claim(answered);
    expect(effectiveStatus(resolved, new Date('2027-01-22T08:59:59Z'))).toBe('resolved');
    expect(effectiveStatus(resolved, new Date('2027-01-22T09:00:00Z'))).toBe('closed');
  });

  it('lets the buyer ask staff only after the store had its days, or within the days after its answer', () => {
    const open = claim();
    expect(stepRefusal(open, 'dispute', new Date('2027-01-16T09:00:00Z'))).toEqual({
      code: 'claims.answer_window_open',
      params: { days: 3 },
    });
    expect(stepRefusal(open, 'dispute', new Date('2027-01-17T09:00:00Z'))).toBeUndefined();
    expect(stepRefusal(open, 'withdraw', new Date('2027-01-16T09:00:00Z'))).toBeUndefined();

    const resolved = claim(answered);
    expect(stepRefusal(resolved, 'dispute', new Date('2027-01-20T09:00:00Z'))).toBeUndefined();
    expect(stepRefusal(resolved, 'withdraw', new Date('2027-01-20T09:00:00Z'))).toEqual({
      code: 'claims.claim_not_open',
      params: { status: 'resolved' },
    });
    expect(stepRefusal(resolved, 'dispute', new Date('2027-01-22T09:00:00Z'))).toEqual({
      code: 'claims.dispute_window_closed',
      params: { days: 7 },
    });
    expect(stepRefusal(resolved, 'resolve', new Date('2027-01-22T09:00:00Z'))).toEqual({
      code: 'claims.claim_not_open',
      params: { status: 'closed' },
    });
  });

  it('offers each reader the steps it may take now', () => {
    const at = new Date('2027-01-15T10:00:00Z');
    expect(actionsFor(claim(), 'buyer', at)).toEqual(['withdraw']);
    expect(actionsFor(claim(), 'seller', at)).toEqual(['resolve']);
    expect(actionsFor(claim(), 'staff', at)).toEqual(['decide']);
    expect(actionsFor(claim(answered), 'buyer', at)).toEqual(['dispute']);
    expect(actionsFor(claim({ status: 'disputed', disputedAt: at }), 'seller', at)).toEqual([
      'resolve',
    ]);
    const closed = claim({ ...answered, status: 'closed', closedAt: at });
    expect(actionsFor(closed, 'buyer', at)).toEqual([]);
    expect(actionsFor(closed, 'staff', at)).toEqual([]);
  });

  it('refunds at most the packs claimed at the price paid, in whole piastres', () => {
    const open = claim();
    expect(refundCeiling(open).toJSON()).toBe('241.00');
    expect(refundRefusal(open, Money.of('241.00'))).toBeUndefined();
    expect(refundRefusal(open, Money.of('241.01'))).toEqual({
      code: 'claims.refund_too_large',
      params: { maximum: '241.00' },
    });
    expect(refundRefusal(open, Money.of('0'))).toEqual({ code: 'claims.invalid_amount' });
    expect(refundRefusal(open, Money.of('10.005'))).toEqual({ code: 'claims.invalid_amount' });
  });

  it('audits a step with the answer before and after, and the words that came with it', () => {
    const before = claim({ ...answered, status: 'disputed', disputedAt: openedAt });
    const after = claim({
      ...answered,
      status: 'closed',
      resolution: 'refund',
      refundAmount: Money.of('241'),
      resolutionNote: 'Expired on delivery',
      resolvedByKind: 'staff',
      closedAt: openedAt,
      version: 4,
    });
    expect(stepAudit(before, after, 'decided')).toEqual({
      action: 'claim.decided',
      entityType: 'claims.claim',
      entityId: after.id,
      changedFields: ['status', 'resolution', 'refundAmount'],
      before: { status: 'disputed', resolution: 'rejected', refundAmount: null },
      after: {
        status: 'closed',
        resolution: 'refund',
        refundAmount: '241.00',
        note: 'Expired on delivery',
      },
    });
    const disputed = claim({
      ...answered,
      status: 'disputed',
      disputeReason: 'They were fine when we checked',
      disputedAt: openedAt,
    });
    expect(stepAudit(claim(answered), disputed, 'disputed').after).toEqual({
      status: 'disputed',
      resolution: 'rejected',
      refundAmount: null,
      note: 'They were fine when we checked',
    });
  });
});
