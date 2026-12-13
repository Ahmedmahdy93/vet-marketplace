import { describe, expect, it } from 'vitest';
import { isValidSlug, MAX_SLUG_LENGTH, slugify, slugWithSuffix } from './slug.js';

describe('slugify', () => {
  it('keeps Arabic words and joins them with hyphens', () => {
    expect(slugify('مكملات غذائية وفيتامينات')).toBe('مكملات-غذائية-وفيتامينات');
    expect(slugify('العناية بدون وصفة (ديدان، براغيث)')).toBe('العناية-بدون-وصفة-ديدان-براغيث');
  });

  it('drops diacritics and the tatweel', () => {
    expect(slugify('مُكَمِّلات')).toBe('مكملات');
    expect(slugify('أدوات جراحيـــة')).toBe('أدوات-جراحية');
  });

  it('lowercases Latin names and strips punctuation', () => {
    expect(slugify('  Supplements & Vitamins! ')).toBe('supplements-vitamins');
    expect(slugify('Flea/Tick 2-in-1')).toBe('flea-tick-2-in-1');
    expect(slugify("Hill's Prescription Diet")).toBe('hill-s-prescription-diet');
  });

  it('normalises to NFC and trims to the limit', () => {
    expect(slugify('éclair')).toBe('éclair');
    const long = slugify('a '.repeat(100));
    expect(Array.from(long).length).toBeLessThanOrEqual(MAX_SLUG_LENGTH);
    expect(long.endsWith('-')).toBe(false);
  });

  it('gives nothing for a name without letters or digits', () => {
    expect(slugify('***')).toBe('');
  });
});

describe('isValidSlug', () => {
  it('accepts what slugify makes and refuses the rest', () => {
    expect(isValidSlug('supplements-vitamins')).toBe(true);
    expect(isValidSlug('مكملات-غذائية')).toBe(true);
    expect(isValidSlug('Supplements')).toBe(false);
    expect(isValidSlug('two words')).toBe(false);
    expect(isValidSlug('-leading')).toBe(false);
    expect(isValidSlug('double--hyphen')).toBe(false);
    expect(isValidSlug('with.dot')).toBe(false);
    expect(isValidSlug('')).toBe(false);
  });
});

describe('slugWithSuffix', () => {
  it('appends the number and keeps the limit', () => {
    expect(slugWithSuffix('cats', 2)).toBe('cats-2');
    const long = slugWithSuffix('x'.repeat(MAX_SLUG_LENGTH), 12);
    expect(long.length).toBe(MAX_SLUG_LENGTH);
    expect(long.endsWith('-12')).toBe(true);
  });
});
