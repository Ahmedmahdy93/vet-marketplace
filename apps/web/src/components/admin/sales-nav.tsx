'use client';

import { useTranslations } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';
import { deskClaimsPath } from '@/lib/claims/forms';
import { deskStatementsPath } from '@/lib/commission/forms';
import { deskOrdersPath, deskPaymentsPath } from '@/lib/orders/forms';
import { deskQuotesPath } from '@/lib/quotes/forms';
import { cn } from '@/lib/utils';

const ITEMS = [
  { href: deskOrdersPath(), key: 'orders' },
  { href: deskPaymentsPath(), key: 'payments' },
  { href: deskClaimsPath(), key: 'claims' },
  { href: deskQuotesPath(), key: 'quotes' },
  { href: deskStatementsPath(), key: 'statements' },
] as const;

/** The orders, payments, claims and quotes desks and the monthly statements. */
export function SalesNav() {
  const t = useTranslations('admin.sales.nav');
  const pathname = usePathname();
  return (
    <nav aria-label={t('label')}>
      <ul className="flex flex-wrap gap-2">
        {ITEMS.map(({ href, key }) => {
          const current = pathname.startsWith(href);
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
