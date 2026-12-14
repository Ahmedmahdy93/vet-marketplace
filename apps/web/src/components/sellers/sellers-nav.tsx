'use client';

import { useTranslations } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';
import { offersPath, sellersPath } from '@/lib/sellers/forms';
import { cn } from '@/lib/utils';

const ITEMS = [
  { href: sellersPath(), match: sellersPath(), key: 'sellers' },
  { href: offersPath(), match: offersPath(), key: 'offers' },
] as const;

/** Sellers, or every seller's offers in one list. */
export function SellersNav() {
  const t = useTranslations('admin.sellers.nav');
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
