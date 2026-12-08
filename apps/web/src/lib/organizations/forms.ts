/** Pure helpers that turn organization and address forms into API bodies. */

export const BUYER_TYPES = ['clinic', 'pet_shop', 'farm', 'consumer'] as const;
export type BuyerType = (typeof BUYER_TYPES)[number];

export const isBuyerType = (value: unknown): value is BuyerType =>
  typeof value === 'string' && (BUYER_TYPES as readonly string[]).includes(value);

export interface OrganizationValues {
  name: string;
  buyerType: string;
  taxNumber: string;
}

const trimmed = (value: string | undefined) => value?.trim() ?? '';

/** Consumers have no tax number; an empty one is left out (the select only offers real types). */
export function createOrganizationBody(values: Partial<OrganizationValues>) {
  const buyerType = isBuyerType(values.buyerType) ? values.buyerType : 'clinic';
  const taxNumber = trimmed(values.taxNumber);
  return {
    name: trimmed(values.name),
    buyerType,
    ...(buyerType !== 'consumer' && taxNumber !== '' && { taxNumber }),
  };
}

/** `version` is the one the form was rendered with: the API answers 409 when it moved on. */
export function updateOrganizationBody(values: Partial<OrganizationValues>, version: number) {
  const taxNumber = trimmed(values.taxNumber);
  return { name: trimmed(values.name), taxNumber: taxNumber === '' ? null : taxNumber, version };
}

export interface AddressValues {
  label: string;
  contactName: string;
  phone: string;
  regionCode: string;
  city: string;
  addressLine: string;
}

export function addressBody(values: Partial<AddressValues>, isDefault: boolean) {
  const label = trimmed(values.label);
  return {
    label: label === '' ? null : label,
    regionCode: trimmed(values.regionCode),
    city: trimmed(values.city),
    addressLine: trimmed(values.addressLine),
    contactName: trimmed(values.contactName),
    phone: trimmed(values.phone),
    isDefault,
  };
}

/** The hidden `version` field, or 0 when it is missing or not a number (the API then answers 422). */
export function versionFrom(value: FormDataEntryValue | null): number {
  const version = typeof value === 'string' ? Number(value) : Number.NaN;
  return Number.isInteger(version) && version >= 1 ? version : 0;
}

export const organizationPath = (organizationId: string, sub = ''): string =>
  `/organizations/${organizationId}${sub}`;
