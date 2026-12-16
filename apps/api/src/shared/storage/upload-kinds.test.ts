import { describe, expect, it } from 'vitest';
import { UPLOAD_KIND_NAMES, UPLOAD_KINDS, uploadKey, uploadKeyPattern } from './upload-kinds.js';

const id = '01939d6e-2f6a-7b1c-8d2e-3f4a5b6c7d8e';
const now = new Date('2026-12-07T21:00:00Z');

describe('upload kinds', () => {
  it('builds keys from the kind, the month and a fresh id, never from the client', () => {
    expect(uploadKey('verification_document', 'application/pdf', id, now)).toBe(
      `verification-documents/2026/12/${id}.pdf`,
    );
    expect(uploadKey('product_image', 'image/jpeg', id, now)).toBe(
      `product-images/2026/12/${id}.jpg`,
    );
    expect(() => uploadKey('claim_photo', 'image/gif', id, now)).toThrow(/No extension/);
  });

  it('accepts only its own keys per kind', () => {
    const pattern = uploadKeyPattern('verification_document');
    expect(pattern.test(`verification-documents/2026/12/${id}.pdf`)).toBe(true);
    expect(pattern.test(`verification-documents/2026/12/${id}.webp`)).toBe(true);
    expect(pattern.test(`payment-proofs/2026/12/${id}.pdf`)).toBe(false);
    expect(pattern.test(`verification-documents/2026/12/${id}.exe`)).toBe(false);
    expect(pattern.test(`verification-documents/2026/12/../${id}.pdf`)).toBe(false);
    expect(uploadKeyPattern('claim_photo').test(`claim-photos/2026/12/${id}.pdf`)).toBe(false);
  });

  it('caps every kind, takes images for documents and photos, and CSV only for imports', () => {
    for (const kind of UPLOAD_KIND_NAMES) {
      const rules = UPLOAD_KINDS[kind];
      expect(rules.maxBytes).toBeGreaterThan(0);
      expect(rules.maxBytes).toBeLessThanOrEqual(20 * 1024 * 1024);
      expect(rules.prefix).toMatch(/^[a-z-]+$/);
      if (kind === 'catalog_import' || kind === 'offer_import') {
        expect(rules.contentTypes).toContain('text/csv');
        expect(rules.contentTypes).not.toContain('image/jpeg');
      } else {
        expect(rules.contentTypes).toContain('image/jpeg');
        expect(rules.contentTypes).not.toContain('text/csv');
      }
    }
    expect(UPLOAD_KINDS.product_image.contentTypes).not.toContain('application/pdf');
    expect(uploadKey('catalog_import', 'application/vnd.ms-excel', id, now)).toBe(
      `catalog-imports/2026/12/${id}.csv`,
    );
    expect(uploadKeyPattern('catalog_import').source).toContain('(csv)$');
    expect(uploadKeyPattern('catalog_import').test(`catalog-imports/2026/12/${id}.csv`)).toBe(true);
    expect(uploadKeyPattern('offer_import').test(`offer-imports/2026/12/${id}.csv`)).toBe(true);
    expect(uploadKeyPattern('offer_import').test(`catalog-imports/2026/12/${id}.csv`)).toBe(false);
  });
});
