import { describe, expect, it } from 'vitest';
import { messageKind } from './template.js';
import { NOTIFIED_EVENTS, type Trigger, triggersOf } from './triggers.js';

const sellerId = '0193a5c0-1111-7aaa-8bbb-000000000001';
const organizationId = '0193a5c0-1111-7aaa-8bbb-000000000002';
const productId = '0193a5c0-1111-7aaa-8bbb-000000000003';
const orderId = '0193a5c0-1111-7aaa-8bbb-000000000004';
const paymentId = '0193a5c0-1111-7aaa-8bbb-000000000005';
const proofId = '0193a5c0-1111-7aaa-8bbb-000000000006';

const about = { sellerId, organizationId, orderId };

function step(
  type: string,
  actorKind: string,
  extra: Record<string, unknown> = {},
): { type: string; payload: Record<string, unknown> } {
  return {
    type,
    payload: {
      ...about,
      number: '1042-1',
      checkoutId: productId,
      sellerName: 'Nile Vet',
      sellerIsPlatform: false,
      paymentMethod: 'cod',
      fromStatus: 'placed',
      status: 'accepted',
      actorKind,
      reason: null,
      changedAt: '2026-12-15T10:00:00.000Z',
      totalDue: '1285.50',
      commissionTotal: '64.28',
      ...extra,
    },
  };
}

const requestedBy = '0193a5c0-1111-7aaa-8bbb-000000000007';

function quote(type: string, extra: Record<string, unknown> = {}) {
  return {
    type,
    payload: {
      quoteId: paymentId,
      requestId: proofId,
      requestNumber: '1001',
      organizationId,
      requestedBy,
      sellerId,
      sellerName: 'Nile Vet',
      status: 'submitted',
      revision: 1,
      ...extra,
    },
  };
}

const claimId = '0193a5c0-1111-7aaa-8bbb-000000000008';
const openedBy = '0193a5c0-1111-7aaa-8bbb-000000000009';

function claim(type: string, extra: Record<string, unknown> = {}) {
  return {
    type,
    payload: {
      claimId,
      number: '1001',
      orderId,
      orderNumber: '1042-1',
      orderLineId: paymentId,
      organizationId,
      openedBy,
      sellerId,
      sellerName: 'Nile Vet',
      sellerIsPlatform: false,
      productId,
      kind: 'expired',
      quantity: 2,
      status: 'open',
      ...extra,
    },
  };
}

function payment(type: string, extra: Record<string, unknown> = {}) {
  return {
    type,
    payload: {
      paymentId,
      ...about,
      orderNumber: '1042-1',
      checkoutId: productId,
      sellerIsPlatform: false,
      method: 'instapay',
      amount: '1285.50',
      status: 'confirmed',
      confirmedByKind: 'seller',
      closedReason: null,
      refundReference: null,
      ...extra,
    },
  };
}

function only(triggers: readonly Trigger[] | undefined): Trigger {
  expect(triggers).toHaveLength(1);
  const [first] = triggers ?? [];
  if (first === undefined) throw new Error('No trigger');
  return first;
}

describe('triggersOf', () => {
  it('maps each seller status event to its template, with the store name', () => {
    expect(
      triggersOf({
        type: 'sellers.SellerApproved',
        payload: { sellerId, name: 'Nile', status: 'active' },
      }),
    ).toEqual([
      {
        templateKey: 'seller_approved',
        audience: 'seller_team',
        sellerId,
        values: { storeName: 'Nile' },
      },
    ]);
    expect(
      only(triggersOf({ type: 'sellers.SellerReinstated', payload: { sellerId, name: 'Nile' } }))
        .templateKey,
    ).toBe('seller_reinstated');
    expect(
      only(triggersOf({ type: 'sellers.SellerClosed', payload: { sellerId, name: 'Nile' } }))
        .templateKey,
    ).toBe('seller_closed');
  });

  it('carries the suspension reason, blank when the event has none', () => {
    expect(
      only(
        triggersOf({
          type: 'sellers.SellerSuspended',
          payload: { sellerId, name: 'Nile', reason: 'Settlement overdue' },
        }),
      ),
    ).toEqual({
      templateKey: 'seller_suspended',
      audience: 'seller_team',
      sellerId,
      values: { storeName: 'Nile', reason: 'Settlement overdue' },
    });
    expect(
      only(triggersOf({ type: 'sellers.SellerSuspended', payload: { sellerId, name: 'Nile' } }))
        .values,
    ).toEqual({ storeName: 'Nile', reason: '' });
  });

  it('maps the organization events to the owners of the organization', () => {
    expect(
      triggersOf({ type: 'organizations.BuyerVerified', payload: { organizationId } }),
    ).toEqual([
      {
        templateKey: 'buyer_verified',
        audience: 'organization_owners',
        organizationId,
        values: {},
      },
    ]);
    expect(
      only(
        triggersOf({
          type: 'organizations.BuyerVerificationRejected',
          payload: { organizationId },
        }),
      ).templateKey,
    ).toBe('buyer_verification_rejected');
  });

  it('maps StockLow with the product to name later', () => {
    expect(
      triggersOf({
        type: 'offers.StockLow',
        payload: { sellerId, productId, offerId: productId, available: 3, threshold: 5 },
      }),
    ).toEqual([
      {
        templateKey: 'stock_low',
        audience: 'seller_team',
        sellerId,
        productId,
        values: { available: 3, threshold: 5 },
      },
    ]);
  });

  it("tells the seller's team of a new order and of a late one", () => {
    expect(
      triggersOf({
        type: 'orders.OrderPlaced',
        payload: {
          ...about,
          number: '1042-2',
          sellerName: 'Nile Vet',
          paymentMethod: 'instapay',
          totalDue: '1285.50',
          lines: [{}, {}, {}],
        },
      }),
    ).toEqual([
      {
        templateKey: 'order_placed',
        audience: 'seller_team',
        ...about,
        values: {
          orderNumber: '1042-2',
          lineCount: 3,
          totalDue: '1285.50',
          paymentMethod: 'instapay',
        },
      },
    ]);
    expect(
      only(
        triggersOf({
          type: 'orders.OrderOverdue',
          payload: { ...about, number: '1042-2', sellerName: 'Nile Vet', kind: 'not_shipped' },
        }),
      ),
    ).toMatchObject({
      templateKey: 'order_overdue',
      audience: 'seller_team',
      values: { orderNumber: '1042-2', kind: 'not_shipped' },
    });
  });

  it("tells the buyer of the seller's steps, with what each step needs", () => {
    expect(only(triggersOf(step('orders.OrderAccepted', 'seller')))).toEqual({
      templateKey: 'order_accepted',
      audience: 'buyer',
      ...about,
      values: {
        orderNumber: '1042-1',
        storeName: 'Nile Vet',
        totalDue: '1285.50',
        paymentMethod: 'cod',
      },
    });
    expect(
      only(
        triggersOf(
          step('orders.OrderShipped', 'seller', {
            status: 'shipped',
            courierName: 'Bosta',
            trackingNumber: null,
          }),
        ),
      ).values,
    ).toEqual({
      orderNumber: '1042-1',
      storeName: 'Nile Vet',
      hasCourier: 'yes',
      courierName: 'Bosta',
      hasTracking: 'no',
      trackingNumber: '',
    });
    expect(
      only(
        triggersOf(step('orders.OrderRejected', 'seller', { status: 'rejected', reason: 'None' })),
      ).values,
    ).toMatchObject({ reason: 'None' });
    expect(
      only(triggersOf(step('orders.OrderDelivered', 'seller', { status: 'delivered' }))),
    ).toMatchObject({ templateKey: 'order_delivered', audience: 'buyer' });
    expect(
      only(
        triggersOf(
          step('orders.OrderDeliveryFailed', 'seller', {
            status: 'delivery_failed',
            reason: 'Closed',
          }),
        ),
      ),
    ).toMatchObject({ templateKey: 'order_delivery_failed', values: { reason: 'Closed' } });
    expect(
      only(
        triggersOf(step('orders.OrderCancelled', 'seller', { status: 'cancelled', reason: 'X' })),
      ),
    ).toMatchObject({
      templateKey: 'order_cancelled',
      audience: 'buyer',
      values: { by: 'seller', reason: 'X' },
    });
  });

  it("tells the seller's team when the buyer cancels, and both sides when staff act", () => {
    expect(
      only(triggersOf(step('orders.OrderCancelled', 'buyer', { status: 'cancelled' }))),
    ).toEqual({
      templateKey: 'order_cancelled_by_buyer',
      audience: 'seller_team',
      ...about,
      values: { orderNumber: '1042-1', hasReason: 'no', reason: '' },
    });
    const staff = triggersOf(
      step('orders.OrderCancelled', 'staff', { status: 'cancelled', reason: 'Asked by phone' }),
    );
    expect(staff?.map((trigger) => [trigger.templateKey, trigger.audience])).toEqual([
      ['order_cancelled', 'buyer'],
      ['order_changed_by_staff', 'seller_team'],
    ]);
    expect(staff?.[0]?.values).toMatchObject({ by: 'staff', reason: 'Asked by phone' });
    expect(staff?.[1]?.values).toEqual({
      orderNumber: '1042-1',
      status: 'cancelled',
      reason: 'Asked by phone',
    });
    expect(
      triggersOf(step('orders.OrderShipped', 'staff', { status: 'shipped', reason: 'R' }))?.map(
        (trigger) => trigger.templateKey,
      ),
    ).toEqual(['order_shipped', 'order_changed_by_staff']);
  });

  it('maps the payment events: an InstaPay confirmation, proofs, refunds owed and made', () => {
    expect(only(triggersOf(payment('payments.PaymentConfirmed')))).toEqual({
      templateKey: 'payment_confirmed',
      audience: 'buyer',
      ...about,
      values: { orderNumber: '1042-1', amount: '1285.50' },
    });
    expect(
      triggersOf(
        payment('payments.PaymentConfirmed', { method: 'cod', confirmedByKind: 'delivery' }),
      ),
    ).toEqual([]);
    const proof = (type: string, rejectionReason: string | null) => ({
      type,
      payload: {
        proofId,
        paymentId,
        ...about,
        orderNumber: '1042-1',
        sellerIsPlatform: false,
        amount: '1285.50',
        status: rejectionReason === null ? 'submitted' : 'rejected',
        hasReference: true,
        hasFile: false,
        rejectionReason,
      },
    });
    expect(only(triggersOf(proof('payments.PaymentProofSubmitted', null)))).toMatchObject({
      templateKey: 'payment_proof_submitted',
      audience: 'seller_team',
      values: { orderNumber: '1042-1', amount: '1285.50' },
    });
    expect(only(triggersOf(proof('payments.PaymentProofRejected', 'Blurry')))).toMatchObject({
      templateKey: 'payment_proof_rejected',
      audience: 'buyer',
      values: { reason: 'Blurry' },
    });
    expect(
      only(
        triggersOf(
          payment('payments.PaymentRefundDue', {
            status: 'refund_due',
            closedReason: 'order_rejected',
          }),
        ),
      ),
    ).toMatchObject({
      templateKey: 'payment_refund_due',
      audience: 'seller_team',
      values: { closedReason: 'order_rejected' },
    });
    expect(
      only(
        triggersOf(
          payment('payments.PaymentRefunded', {
            status: 'refunded',
            closedReason: 'order_cancelled',
            refundReference: 'IPN-1',
          }),
        ),
      ).values,
    ).toEqual({
      orderNumber: '1042-1',
      amount: '1285.50',
      hasReference: 'yes',
      refundReference: 'IPN-1',
    });
  });

  it("tells the seller's team of its monthly statement, and whether anything is due", () => {
    const statement = (status: string) => ({
      type: 'commission.SettlementIssued',
      payload: {
        statementId: paymentId,
        sellerId,
        sellerName: 'Nile Vet',
        month: '2027-01',
        lineCount: 12,
        salesTotal: '9180.00',
        commissionTotal: '459.00',
        adjustmentsTotal: '0.00',
        vatPercent: '14.00',
        vatAmount: '64.26',
        totalDue: status === 'open' ? '523.26' : '0.00',
        dueDate: '2027-02-11',
        status,
        issuedAt: '2027-02-01T01:00:00.000Z',
      },
    });
    expect(triggersOf(statement('open'))).toEqual([
      {
        templateKey: 'settlement_issued',
        audience: 'seller_team',
        sellerId,
        values: {
          storeName: 'Nile Vet',
          month: '2027-01',
          lineCount: 12,
          commissionTotal: '459.00',
          adjustmentsTotal: '0.00',
          hasAdjustments: 'no',
          vatAmount: '64.26',
          totalDue: '523.26',
          dueDate: '2027-02-11',
          hasAmountDue: 'yes',
        },
      },
    ] satisfies Trigger[]);
    expect(triggersOf(statement('settled'))?.[0]?.values.hasAmountDue).toBe('no');
    const adjusted = statement('open');
    expect(
      triggersOf({ ...adjusted, payload: { ...adjusted.payload, adjustmentsTotal: '-12.50' } })?.[0]
        ?.values,
    ).toMatchObject({ adjustmentsTotal: '-12.50', hasAdjustments: 'yes' });
    expect(
      triggersOf({ type: 'commission.SettlementIssued', payload: { sellerId } }),
    ).toBeUndefined();
  });

  it("tells the store's team of an overdue statement, a payment and a reversal", () => {
    const facts = {
      statementId: paymentId,
      sellerId,
      sellerName: 'Nile Vet',
      month: '2027-01',
      totalDue: '523.26',
      dueDate: '2027-02-11',
      overdue: true,
      overdueCount: 1,
      standingVersion: 2,
    };
    const store = { audience: 'seller_team', sellerId } as const;
    expect(
      triggersOf({
        type: 'commission.SettlementOverdue',
        payload: {
          ...facts,
          paidTotal: '0.00',
          balance: '523.26',
          status: 'open',
          overdueAt: '2027-02-12T01:30:00.000Z',
        },
      }),
    ).toEqual([
      {
        ...store,
        templateKey: 'settlement_overdue',
        values: {
          storeName: 'Nile Vet',
          month: '2027-01',
          balance: '523.26',
          dueDate: '2027-02-11',
        },
      },
    ] satisfies Trigger[]);
    const recorded = (kind: string, amount: string, balance: string, status: string) => ({
      type: 'commission.SettlementPaymentRecorded',
      payload: {
        ...facts,
        balance,
        status,
        paymentId: sellerId,
        kind,
        amount,
        method: kind === 'payment' ? 'instapay' : null,
        receivedOn: kind === 'payment' ? '2027-02-14' : null,
        reversesPaymentId: kind === 'payment' ? null : paymentId,
        reason: kind === 'payment' ? null : 'Recorded twice',
      },
    });
    expect(triggersOf(recorded('payment', '523.26', '0.00', 'settled'))).toEqual([
      {
        ...store,
        templateKey: 'settlement_payment_recorded',
        values: {
          storeName: 'Nile Vet',
          month: '2027-01',
          amount: '523.26',
          balance: '0.00',
          settled: 'yes',
        },
      },
    ] satisfies Trigger[]);
    expect(triggersOf(recorded('payment', '23.26', '500.00', 'open'))?.[0]?.values.settled).toBe(
      'no',
    );
    expect(triggersOf(recorded('reversal', '-523.26', '523.26', 'open'))).toEqual([
      {
        ...store,
        templateKey: 'settlement_payment_reversed',
        values: {
          storeName: 'Nile Vet',
          month: '2027-01',
          amount: '523.26',
          balance: '523.26',
          reason: 'Recorded twice',
        },
      },
    ] satisfies Trigger[]);
    expect(
      triggersOf({ type: 'commission.SettlementPaymentRecorded', payload: { sellerId } }),
    ).toBeUndefined();
  });

  it("asks the store's team for a quote, with the Cairo day to answer by", () => {
    expect(
      triggersOf(
        quote('quotes.QuoteRequested', {
          status: 'requested',
          revision: 0,
          itemCount: 3,
          // 23:30 on 20 January in UTC is already the 21st in Cairo.
          answerBy: '2027-01-20T23:30:00.000Z',
        }),
      ),
    ).toEqual([
      {
        templateKey: 'quote_requested',
        audience: 'seller_team',
        sellerId,
        organizationId,
        values: { requestNumber: '1001', itemCount: 3, answerBy: '2027-01-21' },
      },
    ] satisfies Trigger[]);
  });

  it("tells the member who asked and the owners of a store's answer", () => {
    const buyer = {
      audience: 'buyer',
      sellerId,
      organizationId,
      buyerUserId: requestedBy,
    } as const;
    expect(
      triggersOf(
        quote('quotes.QuoteSubmitted', {
          total: '18450.00',
          validUntil: '2027-01-28T10:00:00.000Z',
        }),
      ),
    ).toEqual([
      {
        ...buyer,
        templateKey: 'quote_submitted',
        values: {
          requestNumber: '1001',
          storeName: 'Nile Vet',
          total: '18450.00',
          validUntil: '2027-01-28',
          revised: 'no',
        },
      },
    ] satisfies Trigger[]);
    expect(
      triggersOf(
        quote('quotes.QuoteSubmitted', {
          revision: 2,
          total: '18000.00',
          validUntil: '2027-01-28T10:00:00.000Z',
        }),
      )?.[0]?.values.revised,
    ).toBe('yes');
    expect(
      triggersOf(
        quote('quotes.QuoteDeclined', { status: 'declined', revision: 0, reason: 'No stock' }),
      ),
    ).toEqual([
      {
        ...buyer,
        templateKey: 'quote_declined',
        values: {
          requestNumber: '1001',
          storeName: 'Nile Vet',
          hasReason: 'yes',
          reason: 'No stock',
        },
      },
    ] satisfies Trigger[]);
    expect(triggersOf(quote('quotes.QuoteWithdrawn', { status: 'withdrawn' }))).toEqual([
      {
        ...buyer,
        templateKey: 'quote_withdrawn',
        values: { requestNumber: '1001', storeName: 'Nile Vet' },
      },
    ] satisfies Trigger[]);
  });

  it("tells the store's team when the buyer closes its quote, and sends nothing on acceptance or expiry", () => {
    const store = {
      templateKey: 'quote_closed',
      audience: 'seller_team',
      sellerId,
      organizationId,
    } as const;
    expect(triggersOf(quote('quotes.QuoteRejected', { status: 'rejected', reason: null }))).toEqual(
      [
        {
          ...store,
          values: { requestNumber: '1001', why: 'rejected', hasReason: 'no', reason: '' },
        },
      ] satisfies Trigger[],
    );
    expect(
      triggersOf(
        quote('quotes.QuoteCancelled', {
          status: 'cancelled',
          cancelledBecause: 'another_quote_accepted',
        }),
      ),
    ).toEqual([
      {
        ...store,
        values: {
          requestNumber: '1001',
          why: 'another_quote_accepted',
          hasReason: 'no',
          reason: '',
        },
      },
    ] satisfies Trigger[]);
    expect(triggersOf(quote('quotes.QuoteAccepted', { status: 'accepted' }))).toBeUndefined();
    expect(triggersOf(quote('quotes.QuoteExpired', { status: 'expired' }))).toBeUndefined();
    expect(triggersOf(quote('quotes.QuoteCancelled', { status: 'cancelled' }))).toBeUndefined();
  });

  it("tells the store's team about a claim and the buyer about the store's answer", () => {
    const about = { sellerId, organizationId, orderId, productId, buyerUserId: openedBy };
    expect(
      triggersOf(claim('claims.ClaimOpened', { answerBy: '2027-01-17T09:00:00.000Z' })),
    ).toEqual([
      {
        ...about,
        audience: 'seller_team',
        templateKey: 'claim_opened',
        values: {
          claimNumber: '1001',
          orderNumber: '1042-1',
          kind: 'expired',
          quantity: 2,
          answerBy: '2027-01-17',
        },
      },
    ] satisfies Trigger[]);
    expect(
      triggersOf(
        claim('claims.ClaimResolved', {
          status: 'resolved',
          resolution: 'rejected',
          refundAmount: null,
          note: 'The packs were stored in the sun',
          resolvedByKind: 'seller',
          disputeBy: '2027-01-23T22:30:00.000Z',
        }),
      ),
    ).toEqual([
      {
        ...about,
        audience: 'buyer',
        templateKey: 'claim_resolved',
        values: {
          claimNumber: '1001',
          orderNumber: '1042-1',
          resolution: 'rejected',
          refundAmount: '0.00',
          hasNote: 'yes',
          note: 'The packs were stored in the sun',
          disputeBy: '2027-01-24',
        },
      },
    ] satisfies Trigger[]);
    expect(
      triggersOf(claim('claims.ClaimDisputed', { status: 'disputed', reason: 'They were not' })),
    ).toEqual([
      {
        ...about,
        audience: 'seller_team',
        templateKey: 'claim_disputed',
        values: { claimNumber: '1001', orderNumber: '1042-1', reason: 'They were not' },
      },
    ] satisfies Trigger[]);
    expect(triggersOf(claim('claims.ClaimWithdrawn', { status: 'withdrawn' }))).toEqual([
      {
        ...about,
        audience: 'seller_team',
        templateKey: 'claim_withdrawn',
        values: { claimNumber: '1001', orderNumber: '1042-1' },
      },
    ] satisfies Trigger[]);
  });

  it("tells both sides staff's decision, and nothing when the store's answer stood", () => {
    const decided = {
      status: 'closed',
      resolution: 'refund',
      refundAmount: '240.00',
      note: 'Expired on delivery',
      commissionPercent: '5.000',
    };
    const values = {
      claimNumber: '1001',
      orderNumber: '1042-1',
      resolution: 'refund',
      refundAmount: '240.00',
      reason: 'Expired on delivery',
    };
    const about = { sellerId, organizationId, orderId, productId, buyerUserId: openedBy };
    expect(triggersOf(claim('claims.ClaimClosed', { ...decided, decidedBy: 'staff' }))).toEqual([
      { ...about, audience: 'buyer', templateKey: 'claim_decided', values },
      { ...about, audience: 'seller_team', templateKey: 'claim_decided', values },
    ] satisfies Trigger[]);
    expect(triggersOf(claim('claims.ClaimClosed', { ...decided, decidedBy: 'seller' }))).toEqual(
      [],
    );
  });

  it('ignores an event of another kind or with a payload it cannot read', () => {
    expect(
      triggersOf({ type: 'sellers.SellerUpdated', payload: { sellerId, name: 'Nile' } }),
    ).toBeUndefined();
    expect(triggersOf({ type: 'sellers.SellerApproved', payload: { sellerId } })).toBeUndefined();
    expect(
      triggersOf({ type: 'offers.StockLow', payload: { sellerId, productId, available: -1 } }),
    ).toBeUndefined();
    expect(triggersOf(step('orders.OrderClosed', 'system', { status: 'closed' }))).toBeUndefined();
    expect(triggersOf(payment('payments.PaymentFailed', { status: 'failed' }))).toBeUndefined();
    expect(
      triggersOf({ type: 'orders.OrderAccepted', payload: { orderId, number: '1042-1' } }),
    ).toBeUndefined();
  });

  it('maps every event it subscribes to, with values every template may use', () => {
    const payloads: Record<string, { type: string; payload: Record<string, unknown> }> = {
      'sellers.SellerApproved': {
        type: 'sellers.SellerApproved',
        payload: { sellerId, name: 'Nile' },
      },
      'sellers.SellerSuspended': {
        type: 'sellers.SellerSuspended',
        payload: { sellerId, name: 'Nile', reason: null },
      },
      'sellers.SellerReinstated': {
        type: 'sellers.SellerReinstated',
        payload: { sellerId, name: 'Nile' },
      },
      'sellers.SellerClosed': { type: 'sellers.SellerClosed', payload: { sellerId, name: 'Nile' } },
      'organizations.BuyerVerified': {
        type: 'organizations.BuyerVerified',
        payload: { organizationId },
      },
      'organizations.BuyerVerificationRejected': {
        type: 'organizations.BuyerVerificationRejected',
        payload: { organizationId },
      },
      'offers.StockLow': {
        type: 'offers.StockLow',
        payload: { sellerId, productId, available: 0, threshold: 5 },
      },
      'orders.OrderPlaced': {
        type: 'orders.OrderPlaced',
        payload: {
          ...about,
          number: '1042-1',
          sellerName: 'Nile',
          paymentMethod: 'cod',
          totalDue: '10.00',
          lines: [{}],
        },
      },
      'orders.OrderOverdue': {
        type: 'orders.OrderOverdue',
        payload: { ...about, number: '1042-1', sellerName: 'Nile', kind: 'not_accepted' },
      },
      'payments.PaymentProofSubmitted': {
        type: 'payments.PaymentProofSubmitted',
        payload: { ...about, orderNumber: '1042-1', amount: '10.00', rejectionReason: null },
      },
      'payments.PaymentProofRejected': {
        type: 'payments.PaymentProofRejected',
        payload: { ...about, orderNumber: '1042-1', amount: '10.00', rejectionReason: 'No' },
      },
      'commission.SettlementIssued': {
        type: 'commission.SettlementIssued',
        payload: {
          statementId: paymentId,
          sellerId,
          sellerName: 'Nile',
          month: '2027-01',
          lineCount: 1,
          commissionTotal: '5.00',
          adjustmentsTotal: '0.00',
          vatAmount: '0.70',
          totalDue: '5.70',
          dueDate: '2027-02-11',
          status: 'open',
        },
      },
      'commission.SettlementOverdue': {
        type: 'commission.SettlementOverdue',
        payload: {
          statementId: paymentId,
          sellerId,
          sellerName: 'Nile',
          month: '2027-01',
          balance: '5.70',
          dueDate: '2027-02-11',
          status: 'open',
        },
      },
      'commission.SettlementPaymentRecorded': {
        type: 'commission.SettlementPaymentRecorded',
        payload: {
          statementId: paymentId,
          sellerId,
          sellerName: 'Nile',
          month: '2027-01',
          balance: '0.00',
          dueDate: '2027-02-11',
          status: 'settled',
          kind: 'payment',
          amount: '5.70',
          reason: null,
        },
      },
    };
    const quoteExtras: Record<string, Record<string, unknown>> = {
      'quotes.QuoteRequested': { itemCount: 1, answerBy: '2027-01-21T10:00:00.000Z' },
      'quotes.QuoteSubmitted': { total: '10.00', validUntil: '2027-01-28T10:00:00.000Z' },
      'quotes.QuoteDeclined': { reason: null },
      'quotes.QuoteRejected': { reason: 'R' },
      'quotes.QuoteCancelled': { cancelledBecause: 'request_cancelled' },
    };
    const claimExtras: Record<string, Record<string, unknown>> = {
      'claims.ClaimOpened': { answerBy: '2027-01-17T09:00:00.000Z' },
      'claims.ClaimResolved': {
        resolution: 'refund',
        refundAmount: '10.00',
        note: null,
        disputeBy: '2027-01-24T09:00:00.000Z',
      },
      'claims.ClaimDisputed': { reason: 'R' },
      'claims.ClaimClosed': {
        resolution: 'replace',
        refundAmount: null,
        note: 'R',
        decidedBy: 'staff',
      },
    };
    for (const type of NOTIFIED_EVENTS) {
      const event =
        payloads[type] ??
        (type.startsWith('payments.')
          ? payment(type)
          : type.startsWith('quotes.')
            ? quote(type, quoteExtras[type])
            : type.startsWith('claims.')
              ? claim(type, claimExtras[type])
              : step(type, 'staff', { reason: 'R' }));
      const triggers = triggersOf(event);
      expect(triggers, type).toBeDefined();
      expect(triggers?.length, type).toBeGreaterThan(0);
      for (const trigger of triggers ?? []) {
        // Every value a trigger gives is one its template's kind declares.
        const params = messageKind(trigger.templateKey).params;
        for (const name of Object.keys(trigger.values)) expect(params, type).toContain(name);
      }
    }
  });
});
