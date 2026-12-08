import { describe, expect, it } from 'vitest';
import {
  addressBody,
  createOrganizationBody,
  isBuyerType,
  organizationPath,
  updateOrganizationBody,
  versionFrom,
} from '../src/lib/organizations/forms';

describe('organization bodies', () => {
  it('sends the tax number only when there is one and the buyer is not a consumer', () => {
    expect(
      createOrganizationBody({ name: ' عيادة النور ', buyerType: 'clinic', taxNumber: '' }),
    ).toEqual({
      name: 'عيادة النور',
      buyerType: 'clinic',
    });
    expect(
      createOrganizationBody({ name: 'Nour', buyerType: 'pet_shop', taxNumber: ' 123-456-789 ' }),
    ).toEqual({ name: 'Nour', buyerType: 'pet_shop', taxNumber: '123-456-789' });
    expect(
      createOrganizationBody({ name: 'Me', buyerType: 'consumer', taxNumber: '123456789' }),
    ).toEqual({ name: 'Me', buyerType: 'consumer' });
  });

  it('falls back to a clinic for a type the select never offers', () => {
    expect(createOrganizationBody({ name: 'x', buyerType: 'bank' }).buyerType).toBe('clinic');
    expect(isBuyerType('farm')).toBe(true);
    expect(isBuyerType('bank')).toBe(false);
  });

  it('clears the tax number with null and carries the version the form was rendered with', () => {
    expect(updateOrganizationBody({ name: 'New name', taxNumber: '' }, 3)).toEqual({
      name: 'New name',
      taxNumber: null,
      version: 3,
    });
    expect(updateOrganizationBody({ name: 'n', taxNumber: '123456789' }, 1).taxNumber).toBe(
      '123456789',
    );
  });

  it('reads the hidden version field strictly', () => {
    expect(versionFrom('7')).toBe(7);
    expect(versionFrom('0')).toBe(0);
    expect(versionFrom('1.5')).toBe(0);
    expect(versionFrom('abc')).toBe(0);
    expect(versionFrom(null)).toBe(0);
  });
});

describe('address bodies', () => {
  it('trims every field and turns an empty label into null', () => {
    expect(
      addressBody(
        {
          label: ' ',
          contactName: ' Dr. Mona ',
          phone: ' 01012345678 ',
          regionCode: 'EG-C',
          city: 'Cairo',
          addressLine: ' 12 Nile St ',
        },
        true,
      ),
    ).toEqual({
      label: null,
      regionCode: 'EG-C',
      city: 'Cairo',
      addressLine: '12 Nile St',
      contactName: 'Dr. Mona',
      phone: '01012345678',
      isDefault: true,
    });
    expect(addressBody({ label: 'Branch' }, false).label).toBe('Branch');
  });
});

describe('organizationPath', () => {
  it('builds the pages of one organization', () => {
    expect(organizationPath('org-1')).toBe('/organizations/org-1');
    expect(organizationPath('org-1', '/addresses/new')).toBe('/organizations/org-1/addresses/new');
  });
});
