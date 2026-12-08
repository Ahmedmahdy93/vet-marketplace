/** What a clinic, shop or farm shows to get verified; the staff decision comes with the buyer_verification flow. */
export const DOCUMENT_KINDS = [
  'commercial_register',
  'tax_card',
  'practice_licence',
  'other',
] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

export function isDocumentKind(value: string): value is DocumentKind {
  return (DOCUMENT_KINDS as readonly string[]).includes(value);
}

export interface VerificationDocument {
  readonly id: string;
  readonly organizationId: string;
  readonly kind: DocumentKind;
  /** The object's key in the uploads bucket; never a public URL. */
  readonly storageKey: string;
  readonly contentType: string;
  readonly sizeBytes: number;
  readonly uploadedBy: string;
  readonly createdAt: Date;
}
