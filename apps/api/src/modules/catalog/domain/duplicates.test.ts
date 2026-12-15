import { describe, expect, it } from 'vitest';
import { orderedPair, scorePair } from './duplicates.js';

describe('scorePair', () => {
  it('starts from the names and adds what else the two share', () => {
    expect(
      scorePair({
        nameSimilarity: 0.62,
        sameName: false,
        sameBrand: true,
        samePack: false,
        sameCategory: true,
      }),
    ).toEqual({ score: 0.82, reasons: ['similar_name', 'same_brand', 'same_category'] });
    expect(
      scorePair({
        nameSimilarity: 1,
        sameName: true,
        sameBrand: true,
        samePack: true,
        sameCategory: true,
      }),
    ).toEqual({ score: 1, reasons: ['same_name', 'same_brand', 'same_pack', 'same_category'] });
    expect(
      scorePair({
        nameSimilarity: 0.3,
        sameName: false,
        sameBrand: false,
        samePack: true,
        sameCategory: false,
      }),
    ).toEqual({ score: 0.4, reasons: ['same_pack'] });
  });

  it('orders a pair by id', () => {
    expect(orderedPair('b', 'a')).toEqual(['a', 'b']);
    expect(orderedPair('a', 'b')).toEqual(['a', 'b']);
  });
});
