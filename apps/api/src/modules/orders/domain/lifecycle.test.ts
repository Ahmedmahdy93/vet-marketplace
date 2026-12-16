import { Money } from '@vet/money';
import { describe, expect, it } from 'vitest';
import {
  acceptDueAt,
  canMove,
  closeDueAt,
  deliveredBy,
  nextStatuses,
  openFlag,
  type OverdueFlag,
  reasonFor,
  reasonRule,
  shipDueAt,
  shipsAfterPayment,
  statusAudit,
  statusChangedPayload,
} from './lifecycle.js';
import type { Order, OrderTotals, StatusChange } from './order.js';

const order: Order = {
  id: '019b1f00-0000-7000-8000-000000000001',
  number: '1042-1',
  checkoutId: '019b1f00-0000-7000-8000-000000000002',
  checkoutPosition: 1,
  organizationId: '019b1f00-0000-7000-8000-000000000003',
  organizationName: 'Pyramids Vet Clinic',
  sellerId: '019b1f00-0000-7000-8000-000000000004',
  sellerName: 'Nile Vet Supplies',
  sellerIsPlatform: false,
  status: 'accepted',
  paymentMethod: 'cod',
  deliveryFee: Money.of('45'),
  roundingAmount: Money.zero(),
  shipTo: {
    regionCode: 'EG-GZ',
    city: 'Giza',
    addressLine: '12 Haram Street',
    contactName: 'Dr. Mona',
    phone: '+201012345678',
  },
  sellerTaxNumber: '123456789',
  sellerLegalName: 'Nile Vet Supplies LLC',
  sellerCommercialRegisterNumber: '54321',
  sellerAddress: { regionCode: 'EG-GZ', city: 'الجيزة', addressLine: '5 شارع المساحة' },
  buyerTaxNumber: null,
  placedBy: '019b1f00-0000-7000-8000-000000000005',
  placedAt: new Date('2026-12-15T10:00:00Z'),
  version: 3,
  updatedAt: new Date('2026-12-15T12:00:00Z'),
};

const totals: OrderTotals = {
  linesTotal: Money.of('1100'),
  vatTotal: Money.zero(),
  commissionTotal: Money.of('82.50'),
  deliveryFee: Money.of('45'),
  roundingAmount: Money.zero(),
  totalDue: Money.of('1145'),
  lineCount: 1,
};

function change(overrides: Partial<StatusChange> = {}): StatusChange {
  return {
    id: '019b1f00-0000-7000-8000-000000000006',
    orderId: order.id,
    fromStatus: 'placed',
    toStatus: 'accepted',
    actorKind: 'seller',
    changedBy: '019b1f00-0000-7000-8000-000000000007',
    reason: null,
    createdAt: new Date('2026-12-15T12:00:00Z'),
    ...overrides,
  };
}

function flag(kind: OverdueFlag['kind']): OverdueFlag {
  return {
    id: `019b1f00-0000-7000-8000-00000000001${kind === 'not_accepted' ? '1' : '2'}`,
    orderId: order.id,
    kind,
    dueAt: new Date('2026-12-16T10:00:00Z'),
    raisedAt: new Date('2026-12-16T10:15:00Z'),
  };
}

describe('order lifecycle', () => {
  it('lets each side take only its own steps', () => {
    expect(nextStatuses('placed', 'seller')).toEqual(['accepted', 'rejected']);
    expect(nextStatuses('placed', 'buyer')).toEqual(['cancelled']);
    expect(nextStatuses('accepted', 'seller')).toEqual(['shipped', 'cancelled']);
    expect(nextStatuses('accepted', 'buyer')).toEqual(['cancelled']);
    expect(nextStatuses('shipped', 'seller')).toEqual(['delivered', 'delivery_failed']);
    expect(nextStatuses('shipped', 'buyer')).toEqual([]);
    expect(nextStatuses('delivered', 'seller')).toEqual([]);
    expect(nextStatuses('delivered', 'system')).toEqual(['closed']);
    expect(nextStatuses('placed', 'staff')).toEqual(['accepted', 'rejected', 'cancelled']);
    expect(nextStatuses('delivered', 'staff')).toEqual([]);
    for (const end of ['rejected', 'cancelled', 'delivery_failed', 'closed'] as const) {
      for (const actor of ['buyer', 'seller', 'staff', 'system'] as const) {
        expect(nextStatuses(end, actor)).toEqual([]);
      }
    }
    // An InstaPay order waiting for its payment cannot ship yet.
    expect(nextStatuses('accepted', 'seller', true)).toEqual(['cancelled']);
    expect(nextStatuses('accepted', 'staff', true)).toEqual(['cancelled']);
    expect(shipsAfterPayment(order)).toBe(false);
    expect(shipsAfterPayment({ ...order, paymentMethod: 'instapay' })).toBe(true);
    expect(shipsAfterPayment({ ...order, paymentMethod: 'instapay', status: 'shipped' })).toBe(
      false,
    );
    // A new order is rejected by the seller, never cancelled; nobody but the job closes.
    expect(canMove('placed', 'cancelled', 'seller')).toBe(false);
    expect(canMove('delivered', 'closed', 'staff')).toBe(false);
    expect(canMove('placed', 'shipped', 'seller')).toBe(false);
  });

  it('asks for a reason where the other side needs one', () => {
    expect(reasonRule('rejected', 'seller')).toBe('required');
    expect(reasonRule('delivery_failed', 'seller')).toBe('required');
    expect(reasonRule('cancelled', 'seller')).toBe('required');
    expect(reasonRule('cancelled', 'buyer')).toBe('optional');
    expect(reasonRule('accepted', 'seller')).toBe('none');
    expect(reasonRule('accepted', 'staff')).toBe('required');
    expect(reasonRule('closed', 'system')).toBe('none');

    expect(reasonFor('rejected', 'seller', '  Out of stock  ')).toBe('Out of stock');
    expect(reasonFor('rejected', 'seller', '   ')).toBeUndefined();
    expect(reasonFor('rejected', 'seller', 'x'.repeat(501))).toBeUndefined();
    expect(reasonFor('cancelled', 'buyer', undefined)).toBeNull();
    expect(reasonFor('cancelled', 'buyer', 'Ordered twice')).toBe('Ordered twice');
    expect(reasonFor('accepted', 'seller', 'ignored')).toBeNull();
    expect(reasonFor('shipped', 'staff', null)).toBeUndefined();
  });

  it('dates the deadlines from the placing and the delivery', () => {
    const placedAt = new Date('2026-12-15T10:00:00Z');
    expect(acceptDueAt(placedAt, 24).toISOString()).toBe('2026-12-16T10:00:00.000Z');
    expect(shipDueAt(placedAt, 0).toISOString()).toBe('2026-12-16T10:00:00.000Z');
    expect(shipDueAt(placedAt, 3).toISOString()).toBe('2026-12-18T10:00:00.000Z');
    const deliveredAt = new Date('2026-12-20T08:00:00Z');
    expect(closeDueAt(deliveredAt, 7).toISOString()).toBe('2026-12-27T08:00:00.000Z');
    expect(deliveredBy(new Date('2026-12-27T08:00:00Z'), 7).toISOString()).toBe(
      deliveredAt.toISOString(),
    );
  });

  it('counts a flag as open only while the order sits in the status it was raised for', () => {
    const flags = [flag('not_accepted'), flag('not_shipped')];
    expect(openFlag({ status: 'placed' }, flags)?.kind).toBe('not_accepted');
    expect(openFlag({ status: 'accepted' }, flags)?.kind).toBe('not_shipped');
    expect(openFlag({ status: 'accepted' }, [flag('not_accepted')])).toBeNull();
    expect(openFlag({ status: 'shipped' }, flags)).toBeNull();
  });

  it('publishes ids, amounts, the reason and the courier, never the address', () => {
    const shipped = change({ fromStatus: 'accepted', toStatus: 'shipped' });
    const shipment = {
      id: '019b1f00-0000-7000-8000-000000000008',
      orderId: order.id,
      courierName: 'Bosta',
      trackingNumber: 'BST-1234',
      createdAt: shipped.createdAt,
    };
    const payload = statusChangedPayload(
      { ...order, status: 'shipped' },
      shipped,
      totals,
      shipment,
    );
    expect(payload).toMatchObject({
      orderId: order.id,
      number: '1042-1',
      fromStatus: 'accepted',
      status: 'shipped',
      actorKind: 'seller',
      reason: null,
      totalDue: '1145.00',
      commissionTotal: '82.50',
      courierName: 'Bosta',
      trackingNumber: 'BST-1234',
    });
    expect(JSON.stringify(payload)).not.toMatch(/Haram|Mona|\+20|Pyramids/);

    expect(statusAudit(shipped, shipment)).toEqual({
      action: 'order.shipped',
      entityType: 'orders.order',
      entityId: order.id,
      changedFields: ['status', 'shipment'],
      before: { status: 'accepted' },
      after: { status: 'shipped', courierName: 'Bosta', trackingNumber: 'BST-1234' },
    });
    const rejected = change({ toStatus: 'rejected', reason: 'Out of stock' });
    expect(statusAudit(rejected, null)).toMatchObject({
      action: 'order.rejected',
      changedFields: ['status'],
      after: { status: 'rejected', reason: 'Out of stock' },
    });
  });
});
