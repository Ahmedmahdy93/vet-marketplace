'use client';

import { useTranslations } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';
import { productsPath, termsPath } from '@/lib/catalog/forms';
import { cn } from '@/lib/utils';

const ITEMS = [
  { href: productsPath(), match: productsPath(), key: 'products' },
  { href: termsPath('categories'), match: '/admin/catalog/terms', key: 'terms' },
] as const;

/** Products or terms: the two halves of the catalog. */
export function CatalogNav() {
  const t = useTranslations('admin.catalog.nav');
  const pathname = usePathname();
  return (
    <nav aria-label={t('label')}>
      <ul className="flex flex-wrap gap-2">
        {ITEMS.map(({ href, match, key }) => {
          const current = pathname.startsWith(match);
          return (
            <li key={key}>
              <Link
                href={href}
                aria-current={current ? 'page' : undefined}
                className={cn(
                  'inline-flex h-9 items-center rounded-full border px-4 text-label transition-colors',
                  current
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-input text-muted-foreground hover:text-foreground',
                )}
              >
                {t(key)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
