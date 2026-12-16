import { ERROR_CODES, validationIssues } from '@vet/contracts';
import { describe, expect, it } from 'vitest';
import { directionOf, localeTag, primarySubtag } from './languages.js';
import {
  errorText,
  formatMessage,
  hasMessage,
  messageKeys,
  validationIssueText,
} from './messages.js';
import { normalizeDeep, normalizeText } from './normalize.js';
import { parseAcceptLanguage, resolveLanguage } from './resolve-language.js';
import { languageOfText } from './script.js';

describe('languages', () => {
  it('reads primary subtags and directions', () => {
    expect(primarySubtag('ar-EG')).toBe('ar');
    expect(primarySubtag('EN')).toBe('en');
    expect(directionOf('ar')).toBe('rtl');
    expect(directionOf('en')).toBe('ltr');
    expect(localeTag('ar')).toBe('ar-EG-u-nu-latn');
    expect(localeTag('ar', 'arab')).toBe('ar-EG-u-nu-arab');
  });
});

describe('languageOfText', () => {
  it('tells the language of written text from its script', () => {
    expect(languageOfText('مستلزمات بيطرية من القاهرة')).toBe('ar');
    expect(languageOfText('Vet supplies from Cairo')).toBe('en');
    expect(languageOfText('مستلزمات Vet من القاهرة')).toBe('ar');
    expect(languageOfText('Vitamin E 50 mg للحيوانات')).toBe('en');
    expect(languageOfText('12345')).toBe('ar');
  });
});

describe('parseAcceptLanguage', () => {
  it('orders by quality, then by position, and drops q=0', () => {
    expect(parseAcceptLanguage('en-US,ar;q=0.9,fr;q=0.9,de;q=0')).toEqual(['en-US', 'ar', 'fr']);
    expect(parseAcceptLanguage('ar;q=0.5, en')).toEqual(['en', 'ar']);
    expect(parseAcceptLanguage('')).toEqual([]);
    expect(parseAcceptLanguage('*;q=0.1, en;q=garbage')).toEqual(['*']);
  });
});

describe('resolveLanguage', () => {
  it('prefers lang, then Accept-Language, then Arabic', () => {
    expect(resolveLanguage({ lang: 'en', acceptLanguage: 'ar' })).toEqual({
      language: 'en',
      source: 'query',
    });
    expect(resolveLanguage({ acceptLanguage: 'en-US,ar;q=0.5' })).toEqual({
      language: 'en',
      source: 'header',
    });
    expect(resolveLanguage({ acceptLanguage: 'fr-FR,ar-EG;q=0.8' })).toEqual({
      language: 'ar',
      source: 'header',
    });
    expect(resolveLanguage({})).toEqual({ language: 'ar', source: 'default' });
  });

  it('ignores a lang that is not an active language', () => {
    expect(resolveLanguage({ lang: 'fr', acceptLanguage: 'en' })).toEqual({
      language: 'en',
      source: 'header',
    });
    expect(resolveLanguage({ lang: 'en', active: ['ar'] })).toEqual({
      language: 'ar',
      source: 'default',
    });
  });

  it('treats * as no preference', () => {
    expect(resolveLanguage({ acceptLanguage: '*' })).toEqual({ language: 'ar', source: 'default' });
    expect(resolveLanguage({ acceptLanguage: 'fr, *;q=0.5, en;q=0.4' })).toEqual({
      language: 'ar',
      source: 'default',
    });
  });
});

describe('normalizeText', () => {
  it('turns Arabic-Indic and Persian digits into ASCII and ٫ into a dot', () => {
    expect(normalizeText('٠١٠١٢٣٤٥٦٧٨')).toBe('01012345678');
    expect(normalizeText('۱۲۳')).toBe('123');
    expect(normalizeText('١٢٫٥ ج.م')).toBe('12.5 ج.م');
    expect(normalizeText('abc 123')).toBe('abc 123');
  });

  it('applies NFC', () => {
    expect(normalizeText('é')).toBe('é');
  });

  it('walks objects and arrays and leaves keys and other types alone', () => {
    const input = { phone: '٠١٠', lines: [{ qty: '٢', ok: true, n: 3 }], when: null };
    expect(normalizeDeep(input)).toEqual({
      phone: '010',
      lines: [{ qty: '2', ok: true, n: 3 }],
      when: null,
    });
    const date = new Date(0);
    expect(normalizeDeep({ date }).date).toBe(date);
  });
});

describe('messages', () => {
  it('have the same keys in every language', () => {
    expect(messageKeys('ar').sort()).toEqual(messageKeys('en').sort());
  });

  it('cover every error code and every validation reason', () => {
    for (const code of ERROR_CODES) {
      for (const language of ['ar', 'en'] as const) {
        expect(hasMessage(language, `errors.${code}.title`), `${language} ${code} title`).toBe(
          true,
        );
        expect(hasMessage(language, `errors.${code}.detail`), `${language} ${code} detail`).toBe(
          true,
        );
      }
    }
    for (const reason of Object.keys(validationIssues)) {
      expect(hasMessage('ar', `validation.${reason}`)).toBe(true);
      expect(hasMessage('en', `validation.${reason}`)).toBe(true);
    }
  });

  it('format Arabic plurals in all six forms, with Western digits by default', () => {
    const detail = (count: number) => errorText('ar', 'common.validation_failed', { count }).detail;
    expect(detail(0)).toContain('لا توجد حقول غير صالحة');
    expect(detail(1)).toContain('حقل واحد غير صالح');
    expect(detail(2)).toContain('حقلان غير صالحان');
    expect(detail(3)).toContain('3 حقول غير صالحة');
    expect(detail(12)).toContain('12 حقلًا غير صالح');
    expect(detail(100)).toContain('100 حقل غير صالح');
    expect(
      formatMessage('ar', 'errors.common.validation_failed.detail', { count: 3 }, 'arab'),
    ).toContain('٣ حقول');
  });

  it('format English plurals and parameters', () => {
    expect(errorText('en', 'common.validation_failed', { count: 1 }).detail).toBe(
      '1 field is invalid. Review the details and try again.',
    );
    expect(errorText('en', 'common.rate_limited', { retryAfterSeconds: 2 }).detail).toContain(
      'in 2 seconds',
    );
    expect(validationIssueText('en', 'validation.too_small', { minimum: 1 })).toBe(
      'Must be at least 1.',
    );
    expect(validationIssueText('ar', 'validation.unrecognized_key', { key: 'extra' })).toBe(
      'الحقل «extra» غير معروف.',
    );
  });

  it('throw on a missing key', () => {
    expect(() => formatMessage('en', 'errors.nope.title')).toThrow(/Missing en message/);
  });
});
