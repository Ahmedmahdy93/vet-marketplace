import { describe, expect, it } from 'vitest';
import { isCountedVisit, searchCountOf, viewCounterDays } from './browsing.js';

const CHROME =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

describe('isCountedVisit', () => {
  it('counts browsers and drops crawlers, monitors and requests without a browser', () => {
    expect(isCountedVisit(CHROME)).toBe(true);
    expect(
      isCountedVisit('Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'),
    ).toBe(false);
    expect(isCountedVisit('curl/8.5.0')).toBe(false);
    expect(isCountedVisit('')).toBe(false);
    expect(isCountedVisit(undefined)).toBe(false);
  });
});

describe('viewCounterDays', () => {
  it('seals today and the two days before it, in Cairo', () => {
    // 23:30 UTC on the 16th is already the 17th in Cairo (UTC+2).
    expect(viewCounterDays(new Date('2026-12-16T23:30:00Z'))).toEqual([
      '2026-12-17',
      '2026-12-16',
      '2026-12-15',
    ]);
    expect(viewCounterDays(new Date('2027-01-01T08:00:00Z'))).toEqual([
      '2027-01-01',
      '2026-12-31',
      '2026-12-30',
    ]);
  });
});

describe('searchCountOf', () => {
  const at = new Date('2026-12-16T22:15:00Z');
  const search = {
    term: 'فيتامين للقطه',
    script: 'arabic',
    language: 'ar',
    regionCode: 'EG-C',
    resultCount: 0,
    page: 1,
    filters: { categoryId: null },
  };

  it('counts the first page of a search under its Cairo day', () => {
    expect(searchCountOf(search, at)).toEqual({
      day: '2026-12-17',
      languageCode: 'ar',
      term: 'فيتامين للقطه',
      zeroResults: true,
    });
    expect(searchCountOf({ ...search, resultCount: 12 }, at)).toMatchObject({ zeroResults: false });
  });

  it('counts nothing for later pages, dropped terms or payloads that do not parse', () => {
    expect(searchCountOf({ ...search, page: 2 }, at)).toBeNull();
    expect(searchCountOf({ ...search, term: null }, at)).toBeNull();
    expect(searchCountOf({ ...search, term: 'call 01012345678' }, at)).toBeNull();
    expect(searchCountOf({ term: 'x' }, at)).toBeNull();
  });

  it('scrubs the term again, whatever the publisher sent', () => {
    expect(searchCountOf({ ...search, term: '  Drontal   PLUS ' }, at)).toMatchObject({
      term: 'drontal plus',
    });
  });
});
