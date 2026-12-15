/**
 * What may be uploaded, by purpose. The kind picks the key prefix, the accepted file types and
 * the size cap that the signed POST policy enforces; the owning module accepts only keys under
 * its prefix (`uploadKeySchema`), so a payment proof cannot be attached as a licence.
 */
export const UPLOAD_KIND_NAMES = [
  'verification_document',
  'payment_proof',
  'claim_photo',
  'product_image',
  'catalog_import',
  'offer_import',
] as const;
export type UploadKind = (typeof UPLOAD_KIND_NAMES)[number];

export interface UploadRules {
  readonly prefix: string;
  readonly contentTypes: readonly string[];
  readonly maxBytes: number;
}

export const MEBIBYTE = 1024 * 1024;
const IMAGES = ['image/jpeg', 'image/png', 'image/webp'] as const;
const DOCUMENTS = ['application/pdf', ...IMAGES] as const;
/** What browsers report for a .csv file: text/csv, Excel's own type on Windows, or plain text. */
const CSV = ['text/csv', 'application/vnd.ms-excel', 'text/plain'] as const;

export const UPLOAD_KINDS: Readonly<Record<UploadKind, UploadRules>> = {
  verification_document: {
    prefix: 'verification-documents',
    contentTypes: DOCUMENTS,
    maxBytes: 10 * MEBIBYTE,
  },
  payment_proof: { prefix: 'payment-proofs', contentTypes: DOCUMENTS, maxBytes: 10 * MEBIBYTE },
  claim_photo: { prefix: 'claim-photos', contentTypes: IMAGES, maxBytes: 10 * MEBIBYTE },
  product_image: { prefix: 'product-images', contentTypes: IMAGES, maxBytes: 5 * MEBIBYTE },
  /** A CSV file for the catalog's import, which the API reads back from the bucket. */
  catalog_import: { prefix: 'catalog-imports', contentTypes: CSV, maxBytes: 20 * MEBIBYTE },
  /** A CSV file of a seller's offers for the Offers module's import, read back the same way. */
  offer_import: { prefix: 'offer-imports', contentTypes: CSV, maxBytes: 20 * MEBIBYTE },
};

const EXTENSIONS: Readonly<Record<string, string>> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'text/csv': 'csv',
  'application/vnd.ms-excel': 'csv',
  'text/plain': 'csv',
};

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

/** `<prefix>/<yyyy>/<mm>/<uuid>.<ext>`: nothing from the client, so no file name leaks or collides. */
export function uploadKey(kind: UploadKind, contentType: string, id: string, now: Date): string {
  const extension = EXTENSIONS[contentType];
  if (extension === undefined) throw new Error(`No extension for ${contentType}`);
  const year = String(now.getUTCFullYear());
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `${UPLOAD_KINDS[kind].prefix}/${year}/${month}/${id}.${extension}`;
}

/** The keys `uploadKey` makes for one kind, for the owning module's request schema. */
export function uploadKeyPattern(kind: UploadKind): RegExp {
  const extensions = [
    ...new Set(
      UPLOAD_KINDS[kind].contentTypes
        .map((contentType) => EXTENSIONS[contentType])
        .filter((extension) => extension !== undefined),
    ),
  ].join('|');
  return new RegExp(`^${UPLOAD_KINDS[kind].prefix}/[0-9]{4}/[0-9]{2}/${UUID}\\.(${extensions})$`);
}
