import type { Metadata } from 'next';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { type ReactNode, Suspense } from 'react';
import { Analytics } from '@/components/analytics/analytics';
import { ConsentBanner } from '@/components/consent-banner';
import { Providers } from '@/components/providers';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import { SkipLink } from '@/components/skip-link';
import { direction, routing } from '@/i18n/routing';
import { resolveLocale } from '@/i18n/server';
import { plexArabic, plexMono } from '@/lib/fonts';
import { webUrl } from '@/lib/web-url';
import '@/styles/globals.css';

interface LocaleLayoutProps {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: LocaleLayoutProps): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'app' });
  const base = webUrl();
  return {
    // Canonical and hreflang links are absolute once the public origin is known.
    ...(base !== undefined && { metadataBase: new URL(base) }),
    title: { default: t('name'), template: `%s · ${t('name')}` },
    description: t('tagline'),
  };
}

export default async function LocaleLayout({ children, params }: LocaleLayoutProps) {
  const locale = await resolveLocale(params);
  const dir = direction(locale);

  return (
    <html lang={locale} dir={dir} className={`${plexArabic.variable} ${plexMono.variable}`}>
      <body className="flex min-h-dvh flex-col">
        <NextIntlClientProvider>
          <Providers direction={dir}>
            <SkipLink />
            <SiteHeader />
            <main id="main" className="flex-1">
              {children}
            </main>
            <SiteFooter />
            <Suspense fallback={null}>
              <ConsentBanner />
            </Suspense>
            <Suspense fallback={null}>
              <Analytics />
            </Suspense>
          </Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
