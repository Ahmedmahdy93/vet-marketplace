'use client';

import { useLocale, useTranslations } from 'next-intl';
import { buttonVariants } from '@/components/ui/button';
import { Link, usePathname } from '@/i18n/navigation';
import { LANGUAGE_NAMES, routing } from '@/i18n/routing';

/** Links to the same page in the other language. */
export function LanguageSwitcher() {
  const locale = useLocale();
  const pathname = usePathname();
  const t = useTranslations('nav');
  const other = routing.locales.find((candidate) => candidate !== locale) ?? routing.defaultLocale;
  return (
    <Link
      href={pathname}
      locale={other}
      lang={other}
      hrefLang={other}
      aria-label={t('language')}
      className={buttonVariants({ variant: 'ghost', size: 'sm' })}
    >
      {LANGUAGE_NAMES[other]}
    </Link>
  );
}
