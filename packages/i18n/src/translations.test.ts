import { describe, expect, it } from 'vitest';
import { fallbackOrder, pickTranslation } from './translations.js';

describe('fallbackOrder', () => {
  it('tries the requested language, the default, then the rest, each once', () => {
    expect(fallbackOrder('en', 'ar', ['ar', 'en', 'fr'])).toEqual(['en', 'ar', 'fr']);
    expect(fallbackOrder('ar', 'ar', ['ar', 'en'])).toEqual(['ar', 'en']);
    expect(fallbackOrder('fr', 'ar', ['ar', 'en'])).toEqual(['fr', 'ar', 'en']);
  });
});

describe('pickTranslation', () => {
  const rows = [
    { languageCode: 'ar', name: 'مضاد حيوي' },
    { languageCode: 'en', name: 'Antibiotic' },
  ];

  it('takes the first whole row in order', () => {
    expect(pickTranslation(rows, ['en', 'ar'])?.name).toBe('Antibiotic');
    expect(pickTranslation(rows, ['fr', 'ar', 'en'])?.name).toBe('مضاد حيوي');
  });

  it('finds nothing when no listed language has a row', () => {
    expect(pickTranslation(rows, ['fr'])).toBeUndefined();
    expect(pickTranslation([] as typeof rows, ['ar'])).toBeUndefined();
  });
});
