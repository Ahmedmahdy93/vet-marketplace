import { describe, expect, it } from 'vitest';
import {
  barcodeOf,
  keptStems,
  lexiconLanguageOf,
  type QueryLexicon,
  scriptOf,
  scrubSearchTerm,
  tsqueryOf,
} from './query.js';

const lexicon: QueryLexicon = {
  isStopWord: (language, stem) => (language === 'ar' ? stem === 'في' : stem === 'for'),
  synonymsOf: (language, stem) => {
    if (language === 'ar' && stem === 'قطط') return ['قطه', 'قط'];
    if (language === 'en' && stem === 'dog') return ['canine'];
    return undefined;
  },
};

describe('scriptOf', () => {
  it('tells Arabic from Latin by the larger count of letters', () => {
    expect(scriptOf('فيتامين')).toBe('arabic');
    expect(scriptOf('Vitaplus 50 مل')).toBe('latin');
    expect(scriptOf('فيتامينات Vita')).toBe('arabic');
    expect(scriptOf('50 12')).toBe('other');
    expect(lexiconLanguageOf('قطط')).toBe('ar');
    expect(lexiconLanguageOf('dog')).toBe('en');
  });
});

describe('barcodeOf', () => {
  it('accepts 8 to 14 digits, Arabic-Indic too', () => {
    expect(barcodeOf('6221234000011')).toBe('6221234000011');
    expect(barcodeOf(' ٦٢٢١٢٣٤٠٠٠٠١١ ')).toBe('6221234000011');
    expect(barcodeOf('1234567')).toBeNull();
    expect(barcodeOf('01012345678')).toBeNull();
    expect(barcodeOf('201012345678')).toBeNull();
    expect(barcodeOf('12345678')).toBe('12345678');
    expect(barcodeOf('6221234 000011')).toBeNull();
  });
});

describe('keptStems', () => {
  it('drops stop words unless nothing else is left, skips empty stems and caps the count', () => {
    expect(keptStems(['فيتام', 'في', '', 'قطط'], lexicon)).toEqual(['فيتام', 'قطط']);
    expect(keptStems(['في', 'for'], lexicon)).toEqual(['في', 'for']);
    expect(keptStems(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'], lexicon)).toHaveLength(8);
  });
});

describe('tsqueryOf', () => {
  it('drops stop words, joins synonyms and makes the last word a prefix', () => {
    expect(tsqueryOf(['فيتام', 'في', 'قطط'], lexicon)).toBe(
      "'فيتام' & ('قطط':* | 'قطه':* | 'قط':*)",
    );
    expect(tsqueryOf(['dog', 'food'], lexicon)).toBe("('dog' | 'canine') & 'food':*");
  });

  it('keeps the words when they are all stop words, caps the count and quotes safely', () => {
    expect(tsqueryOf(['في'], lexicon)).toBe("'في'");
    expect(tsqueryOf(['for'], lexicon)).toBe("'for':*");
    expect(tsqueryOf([], lexicon)).toBeNull();
    expect(tsqueryOf(['', ''], lexicon)).toBeNull();
    const many = tsqueryOf(['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'a9'], lexicon);
    expect(many?.split(' & ')).toHaveLength(8);
    expect(tsqueryOf(["it's"], lexicon)).toBe("'it''s':*");
    expect(tsqueryOf(['ab'], lexicon)).toBe("'ab'");
  });
});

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
    expect(scrubSearchTerm('vitamin 50 ml')).toBe('vitamin 50 ml');
  });
});
