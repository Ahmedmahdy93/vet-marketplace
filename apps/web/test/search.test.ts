import { describe, expect, it } from 'vitest';
import {
  activeFilterCount,
  apiQuery,
  cleanListingHref,
  facetOptions,
  listingHref,
  pageNumbers,
  parseListingParams,
  withoutFilters,
  withPage,
} from '../src/lib/search/params';

const CATEGORY = '0193b0a0-1234-7abc-8def-0123456789ab';
const BRAND = '0193b0a0-5678-7abc-9def-0123456789ab';

describe('parseListingParams', () => {
  it('reads the words, the filters, the sort and the page', () => {
    expect(
      parseListingParams({
        q: '  دورنتال ',
        category: CATEGORY.toUpperCase(),
        brand: BRAND,
        species: 'dog',
        available: '1',
        min: '100',
        max: '250.5',
        sort: 'price_asc',
        page: '3',
      }),
    ).toEqual({
      q: 'دورنتال',
      categoryId: CATEGORY,
      brandId: BRAND,
      speciesCode: 'dog',
      available: true,
      minPrice: '100',
      maxPrice: '250.5',
      sort: 'price_asc',
      page: 3,
    });
  });

  it('drops what is malformed and starts at the first page', () => {
    expect(
      parseListingParams({
        q: '   ',
        category: 'not-a-uuid',
        species: 'Dog',
        available: 'yes',
        min: '-5',
        max: '1.234',
        sort: 'random',
        page: '0',
      }),
    ).toEqual({ available: false, page: 1 });
    expect(parseListingParams({ page: '999' }).page).toBe(100);
    expect(parseListingParams({ q: ['first', 'second'] }).q).toBe('first');
  });

  it('cuts long words and puts swapped price bounds in order', () => {
    expect(parseListingParams({ q: 'a'.repeat(200) }).q).toHaveLength(120);
    expect(parseListingParams({ min: '300', max: '99.99' })).toMatchObject({
      minPrice: '99.99',
      maxPrice: '300',
    });
  });
});

describe('listingHref', () => {
  it('leaves the defaults out of the address', () => {
    expect(listingHref('/products', { available: false, page: 1 })).toBe('/products');
    expect(
      listingHref('/search', { q: 'cat food', page: 2, available: true, sort: 'newest' }),
    ).toBe('/search?q=cat+food&available=1&sort=newest&page=2');
  });

  it('turns pages and clears filters', () => {
    const params = parseListingParams({ q: 'x', brand: BRAND, min: '10', page: '2' });
    expect(withPage('/search', params, 3)).toBe(`/search?q=x&brand=${BRAND}&min=10&page=3`);
    expect(withoutFilters('/search', params)).toBe('/search?q=x');
    expect(withoutFilters('/products', parseListingParams({ species: 'cat' }))).toBe('/products');
    expect(activeFilterCount(params)).toBe(2);
    expect(activeFilterCount(parseListingParams({ q: 'x', sort: 'newest' }))).toBe(0);
  });
});

describe('cleanListingHref', () => {
  it('leaves a clean address alone', () => {
    const query = { q: 'cat food', brand: BRAND, page: '2' };
    expect(cleanListingHref('/search', query, parseListingParams(query))).toBeUndefined();
    expect(cleanListingHref('/products', {}, parseListingParams({}))).toBeUndefined();
  });

  it("drops the filter form's empty fields, defaults and malformed values, keeping the rest", () => {
    const query = {
      q: 'x',
      category: '',
      brand: '',
      min: '',
      sort: 'newest',
      page: '1',
      utm_source: 'mail',
    };
    expect(cleanListingHref('/search', query, parseListingParams(query))).toBe(
      '/search?q=x&sort=newest&utm_source=mail',
    );
    const malformed = { brand: 'not-a-uuid', page: 'abc' };
    expect(cleanListingHref('/products', malformed, parseListingParams(malformed))).toBe(
      '/products',
    );
    const upper = { category: CATEGORY.toUpperCase() };
    expect(cleanListingHref('/products', upper, parseListingParams(upper))).toBe(
      `/products?category=${CATEGORY}`,
    );
  });
});

describe('apiQuery', () => {
  it('keeps a category page on its category unless a sub-category narrows it', () => {
    const params = parseListingParams({});
    expect(apiQuery(params, { categoryId: CATEGORY })).toEqual({
      categoryId: CATEGORY,
      page: 1,
      limit: 24,
    });
    expect(
      apiQuery(parseListingParams({ category: BRAND }), { categoryId: CATEGORY }),
    ).toMatchObject({ categoryId: BRAND });
  });

  it("lets a brand page's brand win over the query", () => {
    expect(apiQuery(parseListingParams({ brand: CATEGORY }), { brandId: BRAND })).toMatchObject({
      brandId: BRAND,
    });
  });

  it('adds the governorate, availability, prices and sort as the API names them', () => {
    const params = parseListingParams({
      q: 'drontal',
      available: '1',
      min: '10',
      max: '20',
      sort: 'price_desc',
      species: 'dog',
      page: '2',
    });
    expect(apiQuery(params, { regionCode: 'EG-C', limit: 12 })).toEqual({
      q: 'drontal',
      speciesCode: 'dog',
      regionCode: 'EG-C',
      availability: 'available',
      minPrice: '10',
      maxPrice: '20',
      sort: 'price_desc',
      page: 2,
      limit: 12,
    });
  });
});

describe('pageNumbers', () => {
  it('is empty for a single page', () => {
    expect(pageNumbers(1, 1)).toEqual([]);
    expect(pageNumbers(1, 0)).toEqual([]);
  });

  it('keeps the ends, the current page and its neighbours, with gaps between', () => {
    expect(pageNumbers(1, 3)).toEqual([1, 2, 3]);
    expect(pageNumbers(6, 20)).toEqual([1, null, 5, 6, 7, null, 20]);
    expect(pageNumbers(3, 20)).toEqual([1, 2, 3, 4, null, 20]);
    expect(pageNumbers(4, 20)).toEqual([1, 2, 3, 4, 5, null, 20]);
    expect(pageNumbers(20, 20)).toEqual([1, null, 19, 20]);
  });
});

describe('facetOptions', () => {
  it('lists the facet with counts and keeps a chosen value the result no longer has', () => {
    const facet = [
      { id: CATEGORY, name: 'Dewormers', count: 3 },
      { id: BRAND, name: 'Vitamins', count: 1 },
    ];
    expect(facetOptions(facet, (entry) => entry.id, CATEGORY, 'Current')).toEqual([
      { value: CATEGORY, name: 'Dewormers', count: 3 },
      { value: BRAND, name: 'Vitamins', count: 1 },
    ]);
    expect(
      facetOptions(
        [],
        (entry: { id: string; name: string; count: number }) => entry.id,
        BRAND,
        'Current',
      ),
    ).toEqual([{ value: BRAND, name: 'Current', count: 0 }]);
  });
});
