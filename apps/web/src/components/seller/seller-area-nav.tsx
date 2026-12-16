'use client';

import { useTranslations } from 'next-intl';
import { useRef } from 'react';
import { useCurrentTabInView } from '@/components/nav/use-current-tab-in-view';
import { Link, usePathname } from '@/i18n/navigation';
import { SELLER_AREA_SECTIONS, type SellerAreaSection, sellerAreaPath } from '@/lib/seller/forms';
import { cn } from '@/lib/utils';

const SECTIONS = Object.keys(SELLER_AREA_SECTIONS) as SellerAreaSection[];

/** The tabs of one store's dashboard. */
export function SellerAreaNav({ sellerId }: { sellerId: string }) {
  const t = useTranslations('seller.nav');
  const pathname = usePathname();
  const bar = useRef<HTMLElement>(null);
  useCurrentTabInView(bar, pathname);
  return (
    <nav ref={bar} aria-label={t('label')} className="mt-4 -mx-4 overflow-x-auto px-4">
      <ul className="flex w-max min-w-full gap-1 border-b">
        {SECTIONS.map((section) => {
          const href = sellerAreaPath(sellerId, SELLER_AREA_SECTIONS[section]);
          const current = section === 'overview' ? pathname === href : pathname.startsWith(href);
          return (
            <li key={section}>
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
                {t(section)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
