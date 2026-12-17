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

/** The papers staff accept as proof that a buyer is a business, as the API names them. */
export const DOCUMENT_KINDS = [
  'commercial_register',
  'tax_card',
  'practice_licence',
  'other',
] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

export const isDocumentKind = (value: unknown): value is DocumentKind =>
  typeof value === 'string' && (DOCUMENT_KINDS as readonly string[]).includes(value);

/** The `verification_document` upload kind's rules; the API checks them again. */
export const DOCUMENT_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'] as const;
export const MAX_DOCUMENT_BYTES = 10 * 1_048_576;

/** Common upload types by their usual names; anything else shows its media type. */
export function documentTypeName(contentType: string): string {
  const names: Record<string, string> = {
    'application/pdf': 'PDF',
    'image/jpeg': 'JPEG',
    'image/png': 'PNG',
    'image/webp': 'WebP',
  };
  return names[contentType] ?? contentType;
}

export interface DocumentValues {
  kind: string;
  uploadKey: string;
}

/** The select offers only real kinds; anything else is sent as `other`. */
export function documentBody(values: Partial<DocumentValues>) {
  return {
    kind: isDocumentKind(values.kind) ? values.kind : 'other',
    uploadKey: trimmed(values.uploadKey),
  };
}

export type VerificationStatus = 'unverified' | 'pending' | 'verified' | 'rejected';

export interface VerificationReader {
  readonly role: 'owner' | 'member';
  readonly buyerType: BuyerType;
  readonly status: VerificationStatus;
  readonly documentCount: number;
  /** The `buyer_verification` switch. */
  readonly enabled: boolean;
}

export interface VerificationOffer {
  readonly addDocuments: boolean;
  readonly removeDocuments: boolean;
  /** `ready` offers the request, `needs_documents` says a paper is missing first, `none` neither. */
  readonly ask: 'ready' | 'needs_documents' | 'none';
}

/**
 * What the verification page offers its reader, so it never offers a step the API refuses:
 * consumers are never verified and only owners act. The papers stay as they are while staff
 * review them and once the buyer is verified. Asking, and adding papers for it, waits for the
 * switch; an owner may still take back a paper while it is off.
 */
export function verificationOffer(reader: VerificationReader): VerificationOffer {
  const open =
    reader.role === 'owner' &&
    reader.buyerType !== 'consumer' &&
    (reader.status === 'unverified' || reader.status === 'rejected');
  if (!open) return { addDocuments: false, removeDocuments: false, ask: 'none' };
  if (!reader.enabled) return { addDocuments: false, removeDocuments: true, ask: 'none' };
  return {
    addDocuments: true,
    removeDocuments: true,
    ask: reader.documentCount === 0 ? 'needs_documents' : 'ready',
  };
}
