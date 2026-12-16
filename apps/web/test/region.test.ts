import { describe, expect, it } from 'vitest';
import { isZeroAmount, price } from '../src/lib/money';
import { isRegionCode, regionCookieOptions, returnTarget } from '../src/lib/region/cookie';

describe('returnTarget', () => {
  it("takes the page's path and query back, without the locale prefix", () => {
    expect(returnTarget('http://localhost:3001/en/products/drontal?page=2', 'ar')).toEqual({
      locale: 'en',
      href: '/products/drontal?page=2',
    });
    expect(returnTarget('http://localhost:3001/ar', 'en')).toEqual({ locale: 'ar', href: '/' });
    // Stays percent-encoded: a Location header cannot carry Arabic letters.
    expect(
      returnTarget('http://localhost:3001/ar/products/%D8%AF%D9%88%D8%B1?page=2', 'en'),
    ).toEqual({
      locale: 'ar',
      href: '/products/%D8%AF%D9%88%D8%B1?page=2',
    });
  });

  it('goes to the home page without a usable referer', () => {
    expect(returnTarget(null, 'ar')).toEqual({ locale: 'ar', href: '/' });
    expect(returnTarget(undefined, 'en')).toEqual({ locale: 'en', href: '/' });
    expect(returnTarget('not a url', 'en')).toEqual({ locale: 'en', href: '/' });
    expect(returnTarget('http://localhost:3001/fr/products', 'ar')).toEqual({
      locale: 'ar',
      href: '/',
    });
    expect(returnTarget('http://localhost:3001/arabic', 'en')).toEqual({ locale: 'en', href: '/' });
  });
});

describe('isRegionCode', () => {
  it('accepts the ISO 3166-2 codes of the governorates', () => {
    expect(isRegionCode('EG-C')).toBe(true);
    expect(isRegionCode('EG-ALX')).toBe(true);
    expect(isRegionCode('eg-c')).toBe(false);
    expect(isRegionCode('EG-')).toBe(false);
    expect(isRegionCode('EG-ABCD')).toBe(false);
    expect(isRegionCode(undefined)).toBe(false);
  });
});

describe('regionCookieOptions', () => {
  it('keeps the choice for a year, out of reach of scripts', () => {
    expect(regionCookieOptions(true)).toEqual({
      httpOnly: true,
      sameSite: 'lax',
      secure: true,
      path: '/',
      maxAge: 31_536_000,
    });
    expect(regionCookieOptions(false).secure).toBe(false);
  });
});

describe('price', () => {
  it('formats the exact decimal string with Western digits in both languages', () => {
    expect(price('150', 'en')).toMatch(/EGP\s?150\.00/);
    expect(price('1250.5', 'ar')).toContain('1,250.50');
    expect(price('1250.5', 'ar')).toContain('ج.م');
  });

  it('tells a zero amount apart', () => {
    expect(isZeroAmount('0.00')).toBe(true);
    expect(isZeroAmount('0')).toBe(true);
    expect(isZeroAmount('0.01')).toBe(false);
  });
});
