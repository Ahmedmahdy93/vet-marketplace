import { describe, expect, it } from 'vitest';
import { deliveredAtOf, hasInvoice, namesIn } from './invoice.js';
import type { StatusChange } from './order.js';

function change(toStatus: StatusChange['toStatus'], at: string): StatusChange {
  return {
    id: `019b1f00-0000-7000-8000-${at.replace(/\D/g, '').slice(-12)}`,
    orderId: '019b1f00-0000-7000-8000-000000000001',
    fromStatus: null,
    toStatus,
    actorKind: 'seller',
    changedBy: null,
    reason: null,
    createdAt: new Date(at),
  };
}

describe('hasInvoice', () => {
  it('is true once the order is delivered, and stays true when it closes', () => {
    expect(hasInvoice('delivered')).toBe(true);
    expect(hasInvoice('closed')).toBe(true);
  });

  it('is false before the delivery and for an order that ended without one', () => {
    for (const status of [
      'placed',
      'accepted',
      'shipped',
      'rejected',
      'cancelled',
      'delivery_failed',
    ] as const) {
      expect(hasInvoice(status)).toBe(false);
    }
  });
});

describe('deliveredAtOf', () => {
  it('is the time of the step to delivered', () => {
    const changes = [
      change('placed', '2026-12-01T08:00:00Z'),
      change('accepted', '2026-12-01T09:00:00Z'),
      change('shipped', '2026-12-02T09:00:00Z'),
      change('delivered', '2026-12-03T10:30:00Z'),
      change('closed', '2026-12-10T11:00:00Z'),
    ];
    expect(deliveredAtOf(changes)).toEqual(new Date('2026-12-03T10:30:00Z'));
  });

  it('is undefined for an order not delivered', () => {
    expect(deliveredAtOf([change('placed', '2026-12-01T08:00:00Z')])).toBeUndefined();
  });
});

describe('namesIn', () => {
  const translations = [
    { languageCode: 'en', name: 'Ivermectin 1% injection' },
    { languageCode: 'ar', name: 'إيفرمكتين ١٪ حقن' },
    { languageCode: 'fr', name: 'Ivermectine injectable 1 %' },
  ];

  it('keeps the invoice languages, in their order', () => {
    const names = namesIn(translations, ['ar', 'en']);
    expect(names).toEqual({ ar: 'إيفرمكتين ١٪ حقن', en: 'Ivermectin 1% injection' });
    expect(Object.keys(names)).toEqual(['ar', 'en']);
  });

  it('leaves out a language without a name rather than fill it from another', () => {
    expect(namesIn([{ languageCode: 'ar', name: 'سرنجة ٥ مل' }], ['ar', 'en'])).toEqual({
      ar: 'سرنجة ٥ مل',
    });
  });
});
