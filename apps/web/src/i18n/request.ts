import { hasLocale } from 'next-intl';
import { getRequestConfig } from 'next-intl/server';
import { locale as rootLocale } from 'next/root-params';
import { formats } from './formats';
import { type Locale, routing } from './routing';

const messageFiles = {
  ar: () => import('../messages/ar.json'),
  en: () => import('../messages/en.json'),
} satisfies Record<Locale, () => Promise<{ default: unknown }>>;

/**
 * Runs once per request. The locale is the `[locale]` root segment of the URL (which the layout
 * has validated), unless a caller such as generateMetadata names one explicitly.
 */
export default getRequestConfig(async ({ locale: explicit }) => {
  const requested = explicit ?? (await rootLocale());
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;
  return {
    locale,
    messages: (await messageFiles[locale]()).default,
    formats,
    timeZone: 'Africa/Cairo',
  };
});
