'use client';

import { useTranslations } from 'next-intl';
import { useRef } from 'react';
import { useCurrentTabInView } from '@/components/nav/use-current-tab-in-view';
import { Link, usePathname } from '@/i18n/navigation';
import { adminPath } from '@/lib/admin/forms';
import { cn } from '@/lib/utils';

const ITEMS = [
  { sub: '/settings', key: 'settings' },
  { sub: '/features', key: 'features' },
  { sub: '/verifications', key: 'verifications' },
  { sub: '/organizations', key: 'buyers', also: ['/users'] },
  { sub: '/catalog', key: 'catalog' },
  { sub: '/sellers', key: 'sellers', also: ['/offers'] },
  { sub: '/orders', key: 'orders', also: ['/payments', '/claims', '/quotes', '/statements'] },
  { sub: '/stock', key: 'stock' },
  { sub: '/notifications', key: 'notifications' },
  { sub: '/search', key: 'search' },
  { sub: '/analytics', key: 'analytics' },
  { sub: '/audit-log', key: 'auditLog' },
] as const;

export function AdminNav() {
  const t = useTranslations('admin.nav');
  const pathname = usePathname();
  const bar = useRef<HTMLElement>(null);
  useCurrentTabInView(bar, pathname);
  return (
    <nav ref={bar} aria-label={t('label')} className="mt-4 -mx-4 overflow-x-auto px-4">
      <ul className="flex w-max min-w-full gap-1 border-b">
        {ITEMS.map((item) => {
          const { sub, key } = item;
          const href = adminPath(sub);
          const current =
            pathname.startsWith(href) ||
            ('also' in item && item.also.some((also) => pathname.startsWith(adminPath(also))));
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
