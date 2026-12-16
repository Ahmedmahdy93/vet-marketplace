import { describe, expect, it } from 'vitest';
import {
  asciiDigits,
  isBarcode,
  scrubCampaignValue,
  scrubDomain,
  scrubSearchTerm,
} from './scrub.js';

describe('scrubSearchTerm', () => {
  it('unifies the term and keeps barcodes', () => {
    expect(scrubSearchTerm('  Drontal   PLUS ')).toBe('drontal plus');
    expect(scrubSearchTerm('فِيتامين للقطّة أ')).toBe('فيتامين للقطه ا');
    expect(scrubSearchTerm('٦٢٢١٢٣٤٠٠٠٠١١')).toBe('6221234000011');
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
