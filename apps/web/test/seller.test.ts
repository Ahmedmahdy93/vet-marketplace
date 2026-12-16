import { describe, expect, it } from 'vitest';
import {
  applySellerBody,
  canManage,
  latestReason,
  nextSteps,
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

describe('canManage', () => {
  it('lets owners of an open store change it', () => {
    expect(canManage({ role: 'owner', status: 'pending' })).toBe(true);
    expect(canManage({ role: 'owner', status: 'suspended' })).toBe(true);
    expect(canManage({ role: 'owner', status: 'closed' })).toBe(false);
    expect(canManage({ role: 'member', status: 'active' })).toBe(false);
    expect(canManage({ role: null, status: 'active' })).toBe(false);
  });
});

describe('nextSteps', () => {
  const zone = { regionCode: 'EG-C', mode: 'courier' as const, fee: '0.00' };

  it('asks for delivery zones and a team until they exist', () => {
    expect(nextSteps({ id: SELLER, status: 'pending', deliveryZones: [] }, 1)).toEqual([
      { key: 'zones', done: false, href: `/seller/${SELLER}/delivery-zones` },
      { key: 'team', done: false, href: `/seller/${SELLER}/team` },
    ]);
    expect(nextSteps({ id: SELLER, status: 'active', deliveryZones: [zone] }, 2)).toEqual([
      { key: 'zones', done: true, href: `/seller/${SELLER}/delivery-zones` },
      { key: 'team', done: true, href: `/seller/${SELLER}/team` },
    ]);
  });

  it('has nothing left for a closed store', () => {
    expect(nextSteps({ id: SELLER, status: 'closed', deliveryZones: [] }, 1)).toEqual([]);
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
