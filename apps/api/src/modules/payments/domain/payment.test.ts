import { Money } from '@vet/money';
import { describe, expect, it } from 'vitest';
import {
  confirmedByDelivery,
  instapayAccountAudit,
  maskInstapayAddress,
  MAX_PROOFS,
  nextActions,
  normalizeInstapayAddress,
  type Payment,
  paymentAudit,
  paymentPayload,
  type PaymentProof,
  proofRefusal,
  statusAfterOrderEnded,
  stepRefusal,
  stepTarget,
  visibleTo,
} from './payment.js';

const at = new Date('2026-12-15T10:00:00Z');

function payment(overrides: Partial<Payment> = {}): Payment {
  return {
    id: 'p1',
    orderId: 'o1',
    orderNumber: '1042-1',
    checkoutId: 'c1',
    organizationId: 'org1',
    sellerId: 's1',
    sellerIsPlatform: false,
    method: 'instapay',
    amount: Money.of('1285.50'),
    status: 'pending',
    instapayAddress: 'store@instapay',
    confirmedAt: null,
    confirmedBy: null,
    confirmedByKind: null,
    closedReason: null,
    refundedAt: null,
    refundedBy: null,
    refundReference: null,
    version: 1,
    createdAt: at,
    updatedAt: at,
    ...overrides,
  };
}

function proof(overrides: Partial<PaymentProof> = {}): PaymentProof {
  return {
    id: 'pr1',
    paymentId: 'p1',
    reference: 'TX123456',
    storageKey: null,
    contentType: null,
    sizeBytes: null,
    submittedBy: 'u1',
    status: 'submitted',
    reviewedAt: null,
    reviewedBy: null,
    rejectionReason: null,
    createdAt: at,
    ...overrides,
  };
}

describe('normalizeInstapayAddress', () => {
  it('keeps InstaPay addresses in lower case', () => {
    expect(normalizeInstapayAddress('  Vet.Store@InstaPay ')).toBe('vet.store@instapay');
    expect(normalizeInstapayAddress('store@bank')).toBeUndefined();
    expect(normalizeInstapayAddress('@instapay')).toBeUndefined();
  });

  it('turns Egyptian mobile numbers into their local form', () => {
    expect(normalizeInstapayAddress('010 1234 5678')).toBe('01012345678');
    expect(normalizeInstapayAddress('+201112345678')).toBe('01112345678');
    expect(normalizeInstapayAddress('00201512345678')).toBe('01512345678');
    expect(normalizeInstapayAddress('1212345678')).toBe('01212345678');
    expect(normalizeInstapayAddress('01312345678')).toBeUndefined();
    expect(normalizeInstapayAddress('0101234567')).toBeUndefined();
  });
});

describe('maskInstapayAddress', () => {
  it('keeps the start and the end only', () => {
    expect(maskInstapayAddress('vet.store@instapay')).toBe('ve***@instapay');
    expect(maskInstapayAddress('01012345678')).toBe('010*****678');
  });
});

describe('steps', () => {
  it('confirms a pending payment and makes a late InstaPay transfer owed back', () => {
    expect(stepTarget(payment(), 'confirm')).toBe('confirmed');
    expect(stepTarget(payment({ status: 'failed' }), 'confirm')).toBe('refund_due');
    expect(stepTarget(payment({ status: 'failed', method: 'cod' }), 'confirm')).toBeUndefined();
    expect(stepTarget(payment({ status: 'confirmed' }), 'confirm')).toBeUndefined();
    expect(stepTarget(payment({ status: 'refund_due' }), 'refund')).toBe('refunded');
    expect(stepTarget(payment(), 'refund')).toBeUndefined();
  });

  it('keeps staff to own stock and marketplace cash to the delivery', () => {
    expect(stepRefusal(payment(), 'confirm', 'seller')).toBeUndefined();
    expect(stepRefusal(payment(), 'confirm', 'staff')).toEqual({ code: 'payments.not_own_stock' });
    expect(stepRefusal(payment({ sellerIsPlatform: true }), 'confirm', 'staff')).toBeUndefined();
    expect(stepRefusal(payment({ method: 'cod' }), 'confirm', 'seller')).toEqual({
      code: 'payments.cod_confirmed_by_delivery',
    });
    expect(
      stepRefusal(payment({ method: 'cod', sellerIsPlatform: true }), 'confirm', 'staff'),
    ).toBeUndefined();
    expect(stepRefusal(payment({ status: 'refunded' }), 'refund', 'seller')).toEqual({
      code: 'payments.invalid_status_transition',
      params: { status: 'refunded', to: 'refunded' },
    });
  });

  it('follows the order: delivered cash is in, an ended order fails or owes back', () => {
    expect(confirmedByDelivery(payment({ method: 'cod' }))).toBe(true);
    expect(confirmedByDelivery(payment({ method: 'cod', sellerIsPlatform: true }))).toBe(false);
    expect(confirmedByDelivery(payment())).toBe(false);
    expect(statusAfterOrderEnded(payment())).toBe('failed');
    expect(statusAfterOrderEnded(payment({ status: 'confirmed' }))).toBe('refund_due');
    expect(statusAfterOrderEnded(payment({ status: 'failed' }))).toBeUndefined();
  });
});

describe('proofs', () => {
  it('go with InstaPay payments not confirmed yet, five at most', () => {
    expect(proofRefusal(payment(), 0)).toBeUndefined();
    expect(proofRefusal(payment({ status: 'failed' }), 2)).toBeUndefined();
    expect(proofRefusal(payment({ method: 'cod', instapayAddress: null }), 0)).toEqual({
      code: 'payments.proof_not_expected',
      params: { method: 'cod', status: 'pending' },
    });
    expect(proofRefusal(payment({ status: 'confirmed' }), 0)?.code).toBe(
      'payments.proof_not_expected',
    );
    expect(proofRefusal(payment(), MAX_PROOFS)).toEqual({
      code: 'payments.too_many_proofs',
      params: { max: MAX_PROOFS },
    });
  });
});

describe('nextActions', () => {
  it('offers each side what it may do now', () => {
    expect(nextActions(payment(), [], 'buyer')).toEqual(['submit_proof']);
    expect(nextActions(payment(), [proof()], 'seller')).toEqual(['confirm', 'reject_proof']);
    expect(nextActions(payment(), [proof()], 'staff')).toEqual([]);
    expect(nextActions(payment({ sellerIsPlatform: true }), [proof()], 'staff')).toEqual([
      'confirm',
      'reject_proof',
    ]);
    expect(nextActions(payment({ status: 'refund_due' }), [], 'seller')).toEqual(['refund']);
    expect(nextActions(payment({ method: 'cod' }), [], 'seller')).toEqual([]);
    expect(nextActions(payment({ method: 'cod' }), [], 'buyer')).toEqual([]);
  });
});

describe('visibleTo', () => {
  it('shows a payment to its organization, its seller and staff', () => {
    expect(visibleTo(payment(), { kind: 'buyer', organizationId: 'org1', userId: 'u' })).toBe(true);
    expect(visibleTo(payment(), { kind: 'buyer', organizationId: 'org2', userId: 'u' })).toBe(
      false,
    );
    expect(visibleTo(payment(), { kind: 'seller', sellerId: 's2', userId: 'u' })).toBe(false);
    expect(visibleTo(payment(), { kind: 'staff', userId: 'u' })).toBe(true);
  });
});

describe('events and audit', () => {
  it('never carries where the money was sent', () => {
    const payload = paymentPayload(payment());
    expect(payload).toMatchObject({ amount: '1285.50', method: 'instapay', status: 'pending' });
    expect(JSON.stringify(payload)).not.toContain('store@instapay');
  });

  it('records a step and the masked address', () => {
    const refunded = payment({ status: 'refunded', refundReference: 'RF-1' });
    expect(paymentAudit(payment({ status: 'refund_due' }), refunded)).toEqual({
      action: 'payment.refunded',
      entityType: 'payments.payment',
      entityId: 'p1',
      changedFields: ['status', 'refundReference'],
      before: { status: 'refund_due' },
      after: { status: 'refunded', refundReference: 'RF-1' },
    });
    const account = {
      sellerId: 's1',
      address: '01012345678',
      version: 2,
      updatedAt: at,
      updatedBy: 'u',
    };
    expect(instapayAccountAudit(undefined, account)).toMatchObject({
      action: 'instapay_account.set',
      before: { address: null },
      after: { address: '010*****678' },
    });
    expect(instapayAccountAudit(account, { ...account, address: null })).toMatchObject({
      action: 'instapay_account.turned_off',
      before: { address: '010*****678' },
      after: { address: null },
    });
  });
});
