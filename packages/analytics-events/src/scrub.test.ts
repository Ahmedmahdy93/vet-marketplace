import { describe, expect, it } from 'vitest';
import {
  asciiDigits,
  hasValidCheckDigit,
  isBarcode,
  scrubCampaignValue,
  scrubDomain,
  scrubSearchTerm,
} from './scrub.js';

describe('scrubSearchTerm', () => {
  it('unifies the term and keeps barcodes', () => {
    expect(scrubSearchTerm('  Drontal   PLUS ')).toBe('drontal plus');
    expect(scrubSearchTerm('فِيتامين للقطّة أ')).toBe('فيتامين للقطه ا');
    expect(scrubSearchTerm('٦٢٢١٢٣٤٠٠٠٠١٥')).toBe('6221234000015');
    expect(scrubSearchTerm('5012345678900')).toBe('5012345678900');
    expect(scrubSearchTerm('036000291452')).toBe('036000291452');
  });

  it('keeps digits alone only as a barcode that cannot be a phone number', () => {
    // A mobile number with the international prefix, with Egypt's code, a Cairo landline.
    expect(scrubSearchTerm('00201012345678')).toBeNull();
    expect(scrubSearchTerm('201012345678')).toBeNull();
    expect(scrubSearchTerm('2023456789')).toBeNull();
    expect(scrubSearchTerm('23456789')).toBeNull();
    // Barcode lengths, but a wrong check digit or a phone number's start.
    expect(scrubSearchTerm('6221234000011')).toBeNull();
    expect(scrubSearchTerm('2012345678903')).toBeNull();
    expect(scrubSearchTerm('00012345678905')).toBeNull();
    // An EAN-8 is never kept.
    expect(scrubSearchTerm('96385074')).toBeNull();
  });

  it('drops terms that could identify someone, or are too long', () => {
    expect(scrubSearchTerm('mahdy@example.com')).toBeNull();
    expect(scrubSearchTerm('01012345678')).toBeNull();
    expect(scrubSearchTerm('call 0100 123 4567')).toBeNull();
    expect(scrubSearchTerm('order 123456')).toBeNull();
    expect(scrubSearchTerm('x'.repeat(101))).toBeNull();
    expect(scrubSearchTerm('   ')).toBeNull();
    expect(scrubSearchTerm(null)).toBeNull();
    expect(scrubSearchTerm(undefined)).toBeNull();
    expect(scrubSearchTerm('vitamin 50 ml')).toBe('vitamin 50 ml');
  });
});

describe('barcodes and digits', () => {
  it('reads Arabic-Indic and Persian digits as ASCII', () => {
    expect(asciiDigits('٠١٢٣ ۴۵۶')).toBe('0123 456');
  });

  it('knows GTIN lengths and never mistakes a mobile number with the country code for one', () => {
    expect(isBarcode('62212340')).toBe(true);
    expect(isBarcode('6221234000011')).toBe(true);
    expect(isBarcode('201012345678')).toBe(false);
    expect(isBarcode('01012345678')).toBe(false);
  });

  it('checks a GTIN check digit', () => {
    expect(hasValidCheckDigit('6221234000015')).toBe(true);
    expect(hasValidCheckDigit('6221234000011')).toBe(false);
    expect(hasValidCheckDigit('96385074')).toBe(true);
    expect(hasValidCheckDigit('036000291452')).toBe(true);
    expect(hasValidCheckDigit('10614141000415')).toBe(true);
    expect(hasValidCheckDigit('12345')).toBe(false);
  });
});

describe('campaign values and domains', () => {
  it('keeps campaign values under the search term rules', () => {
    expect(scrubCampaignValue(' Facebook ')).toBe('facebook');
    expect(scrubCampaignValue('spring_sale-2027')).toBe('spring_sale-2027');
    expect(scrubCampaignValue('newsletter mahdy@example.com')).toBeNull();
    expect(scrubCampaignValue('lead-01012345678')).toBeNull();
  });

  it('keeps a host name only', () => {
    expect(scrubDomain('WWW.Google.com')).toBe('google.com');
    expect(scrubDomain('m.facebook.com')).toBe('m.facebook.com');
    expect(scrubDomain('localhost')).toBeNull();
    expect(scrubDomain('10.0.0.1')).toBeNull();
    expect(scrubDomain('evil.com/path?email=x')).toBeNull();
    expect(scrubDomain('')).toBeNull();
    expect(scrubDomain(null)).toBeNull();
  });
});
