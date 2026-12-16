'use client';

import { useTranslations } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';
import { deliveriesPath, notificationsPath, TEST_MESSAGE_PATH } from '@/lib/notifications/forms';
import { cn } from '@/lib/utils';

const ITEMS = [
  { href: notificationsPath(), key: 'templates' },
  { href: deliveriesPath(), key: 'deliveries' },
  { href: TEST_MESSAGE_PATH, key: 'testMessage' },
] as const;

/** The templates, the delivery log, or the test message. */
export function NotificationsNav() {
  const t = useTranslations('admin.notifications.nav');
  const pathname = usePathname();
  const current = (href: string): boolean =>
    href === notificationsPath()
      ? pathname === href || pathname.startsWith(`${href}/templates`)
      : pathname.startsWith(href);
  return (
    <nav aria-label={t('label')}>
      <ul className="flex flex-wrap gap-2">
        {ITEMS.map(({ href, key }) => (
          <li key={key}>
            <Link
              href={href}
              aria-current={current(href) ? 'page' : undefined}
              className={cn(
                'inline-flex h-9 items-center rounded-full border px-4 text-label transition-colors',
                current(href)
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-input text-muted-foreground hover:text-foreground',
              )}
            >
              {t(key)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
