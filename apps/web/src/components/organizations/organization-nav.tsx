'use client';

import { useTranslations } from 'next-intl';
import { useRef } from 'react';
import { useCurrentTabInView } from '@/components/nav/use-current-tab-in-view';
import { Link, usePathname } from '@/i18n/navigation';
import { organizationPath } from '@/lib/organizations/forms';
import { cn } from '@/lib/utils';

const ITEMS = [
  { sub: '', key: 'overview' },
  { sub: '/cart', key: 'cart' },
  { sub: '/orders', key: 'orders' },
  { sub: '/quotes', key: 'quotes' },
  { sub: '/claims', key: 'claims' },
  { sub: '/addresses', key: 'addresses' },
  { sub: '/members', key: 'members' },
  { sub: '/verification', key: 'verification' },
] as const;

interface OrganizationNavProps {
  organizationId: string;
  /** Consumers are never verified, so their organizations have no verification tab. */
  verifiable: boolean;
}

export function OrganizationNav({ organizationId, verifiable }: OrganizationNavProps) {
  const t = useTranslations('organizations.nav');
  const pathname = usePathname();
  const bar = useRef<HTMLElement>(null);
  useCurrentTabInView(bar, pathname);
  return (
    <nav ref={bar} aria-label={t('overview')} className="mt-4 -mx-4 overflow-x-auto px-4">
      <ul className="flex w-max min-w-full gap-1 border-b">
        {ITEMS.filter(({ key }) => verifiable || key !== 'verification').map(({ sub, key }) => {
          const href = organizationPath(organizationId, sub);
          const current = sub === '' ? pathname === href : pathname.startsWith(href);
          return (
            <li key={key}>
              <Link
                href={href}
                aria-current={current ? 'page' : undefined}
                className={cn(
                  'inline-flex h-11 items-center border-b-2 px-3 text-label whitespace-nowrap transition-colors',
                  current
                    ? 'border-primary text-primary'
                    : 'border-transparent text-muted-foreground hover:text-foreground',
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
