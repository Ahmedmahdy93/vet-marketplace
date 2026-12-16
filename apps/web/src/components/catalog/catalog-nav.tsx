'use client';

import { useTranslations } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';
import { importsPath } from '@/lib/catalog/csv';
import { productsPath, termsPath } from '@/lib/catalog/forms';
import { duplicatesPath, imageFetchesPath, requestsPath } from '@/lib/catalog/ops';
import { cn } from '@/lib/utils';

const ITEMS = [
  { href: productsPath(), match: productsPath(), key: 'products' },
  { href: termsPath('categories'), match: '/admin/catalog/terms', key: 'terms' },
  { href: duplicatesPath(), match: duplicatesPath(), key: 'duplicates' },
  { href: requestsPath(), match: requestsPath(), key: 'requests' },
  { href: imageFetchesPath(), match: imageFetchesPath(), key: 'imageFetches' },
] as const;

const ADMIN_ITEMS = [{ href: importsPath(), match: importsPath(), key: 'imports' }] as const;

/** The catalog's sections: products, terms, lookalikes, sellers' requests and fetched pictures; admins also get the CSV import. */
export function CatalogNav({ admin }: { admin: boolean }) {
  const t = useTranslations('admin.catalog.nav');
  const pathname = usePathname();
  const items = admin ? [...ITEMS, ...ADMIN_ITEMS] : ITEMS;
  return (
    <nav aria-label={t('label')}>
      <ul className="flex flex-wrap gap-2">
        {items.map(({ href, match, key }) => {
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
