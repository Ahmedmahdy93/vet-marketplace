import { Money } from '@vet/money';
import { describe, expect, it } from 'vitest';
import { diffFlat } from '../../../shared/events/flat-diff.js';
import {
  describeZones,
  flattenSeller,
  languageOfText,
  nextStatus,
  normalizeTaxNumber,
  type Seller,
  SELLER_COMMANDS,
  SELLER_STATUSES,
  sellerEventPayload,
} from './seller.js';

const seller: Seller = {
  id: '019400aa-0000-7000-8000-000000000001',
  name: 'Nile Vet Supplies',
  legalName: 'Nile Veterinary Supplies LLC',
  commercialRegisterNumber: '123456',
  taxNumber: '123456789',
  vatRegisteredFrom: '2024-01-01',
  regionCode: 'EG-C',
  city: 'Cairo',
  addressLine: '12 Nile St',
  about: null,
  aboutLanguage: null,
  minOrderValue: Money.of('500'),
  score: 50,
  status: 'pending',
  isPlatform: false,
  version: 1,
  createdAt: new Date('2026-12-13T10:00:00Z'),
};

describe('seller status commands', () => {
  it('approve, suspend, reinstate and close follow the architecture table', () => {
    expect(nextStatus('pending', 'approve')).toBe('active');
    expect(nextStatus('active', 'suspend')).toBe('suspended');
    expect(nextStatus('suspended', 'reinstate')).toBe('active');
    expect(nextStatus('pending', 'close')).toBe('closed');
    expect(nextStatus('active', 'close')).toBe('closed');
    expect(nextStatus('suspended', 'close')).toBe('closed');
  });

  it('refuses every other move, and nothing leaves closed', () => {
    expect(nextStatus('active', 'approve')).toBeUndefined();
    expect(nextStatus('pending', 'suspend')).toBeUndefined();
    expect(nextStatus('active', 'reinstate')).toBeUndefined();
    for (const command of SELLER_COMMANDS) expect(nextStatus('closed', command)).toBeUndefined();
    for (const status of SELLER_STATUSES) expect(nextStatus(status, 'approve')).not.toBe(status);
  });
});

describe('seller text and numbers', () => {
  it('normalizes tax numbers to nine digits', () => {
    expect(normalizeTaxNumber('123-456-789')).toBe('123456789');
    expect(normalizeTaxNumber(' 123 456 789 ')).toBe('123456789');
    expect(normalizeTaxNumber('12345678')).toBeUndefined();
    expect(normalizeTaxNumber('12345678a')).toBeUndefined();
  });

  it('tells the language of written text from its script', () => {
    expect(languageOfText('مستلزمات بيطرية من القاهرة')).toBe('ar');
    expect(languageOfText('Vet supplies from Cairo')).toBe('en');
    expect(languageOfText('مستلزمات Vet من القاهرة')).toBe('ar');
    expect(languageOfText('Vitamin E 50 mg للحيوانات')).toBe('en');
    expect(languageOfText('12345')).toBe('ar');
  });
});

describe('seller audit and event shapes', () => {
  it('fingerprints the registration details and the address, keeps the rest in clear', () => {
    const flat = flattenSeller(seller);
    expect(flat.name).toBe('Nile Vet Supplies');
    expect(flat.regionCode).toBe('EG-C');
    expect(flat.minOrderValue).toBe('500.00');
    expect(flat.status).toBe('pending');
    for (const key of ['legalName', 'commercialRegisterNumber', 'taxNumber', 'addressLine']) {
      expect(flat[key]).toMatch(/^[0-9a-f]{12}$/);
    }
    expect(flat.about).toBeNull();
  });

  it('shows a changed tax number as changed without quoting it', () => {
    const diff = diffFlat(
      flattenSeller(seller),
      flattenSeller({ ...seller, taxNumber: '987654321' }),
    );
    expect(diff.changedFields).toEqual(['taxNumber']);
    expect(diff.before.taxNumber).not.toContain('123456789');
    expect(diff.after.taxNumber).not.toContain('987654321');
    expect(diff.before.taxNumber).not.toBe(diff.after.taxNumber);
  });

  it('describes delivery zones as one sorted value', () => {
    expect(describeZones([])).toBeNull();
    expect(
      describeZones([
        { regionCode: 'EG-C', mode: 'self', fee: Money.of('0') },
        { regionCode: 'EG-ALX', mode: 'courier', fee: Money.of('45') },
      ]),
    ).toBe('EG-ALX courier 45.00, EG-C self 0.00');
  });

  it('carries the whole state read copies need and nothing from the registration', () => {
    const payload = sellerEventPayload(seller, [
      { regionCode: 'EG-C', mode: 'self', fee: Money.of('0') },
    ]);
    expect(payload).toEqual({
      sellerId: seller.id,
      name: 'Nile Vet Supplies',
      status: 'pending',
      isPlatform: false,
      score: 50,
      regionCode: 'EG-C',
      minOrderValue: '500.00',
      deliveryZones: [{ regionCode: 'EG-C', mode: 'self', fee: '0.00' }],
    });
    expect(JSON.stringify(payload)).not.toContain('123456789');
    expect(JSON.stringify(payload)).not.toContain('Nile St');
  });
});
