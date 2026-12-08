import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';
import { type Locale, routing } from './routing';

/** For layouts and pages: the `[locale]` segment, or the not-found page for anything else. */
export async function resolveLocale(params: Promise<{ locale: string }>): Promise<Locale> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  return locale;
}
