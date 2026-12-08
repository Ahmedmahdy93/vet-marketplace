import { defineRouting } from 'next-intl/routing';

/** Arabic first: `/ar/...` is the default and `/en/...` the second language; `/` redirects. */
export const routing = defineRouting({
  locales: ['ar', 'en'],
  defaultLocale: 'ar',
  localePrefix: 'always',
});

export type Locale = (typeof routing.locales)[number];

export const LANGUAGE_NAMES: Record<Locale, string> = { ar: 'العربية', en: 'English' };

export type Direction = 'rtl' | 'ltr';

export const direction = (locale: Locale): Direction => (locale === 'ar' ? 'rtl' : 'ltr');
