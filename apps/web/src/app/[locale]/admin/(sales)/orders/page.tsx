import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { FilterForm } from '@/components/forms/filter-form';
import { OrderList } from '@/components/orders/order-list';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { loadDeskOrders } from '@/lib/orders/desk-server';
import {
  deskOrderFilterFrom,
  deskOrderPath,
  deskOrdersHref,
  deskOrdersPath,
  isFiltered,
  ORDER_STATUSES,
  OVERDUE_FILTERS,
  withoutParties,
} from '@/lib/orders/forms';

interface PageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'admin.orders' });
  return { title: t('title') };
}

/**
 * The orders desk: every store's orders, newest first, found by status, lateness, number or the
 * days they were placed. A store's or a buyer's link narrows it to them.
 */
export default async function DeskOrdersPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const filter = deskOrderFilterFrom(await searchParams);
  const path = deskOrdersPath();
  const [{ items, nextCursor }, t, tf, statuses] = await Promise.all([
    loadDeskOrders(locale, filter),
    getTranslations('admin.orders'),
    getTranslations('orderDesk.filters'),
    getTranslations('buyer.orderStatuses'),
  ]);
  const narrowed = filter.sellerId !== undefined || filter.organizationId !== undefined;

  return (
    <>
      <div>
        <h2 className="text-h2">{t('title')}</h2>
        <p className="mt-1 max-w-prose text-body-sm text-muted-foreground">{t('intro')}</p>
      </div>
      <FilterForm
        path={path}
        hidden={{ sellerId: filter.sellerId, organizationId: filter.organizationId }}
        fields={[
          {
            kind: 'select',
            name: 'status',
            label: tf('status'),
            value: filter.status ?? '',
            anyLabel: tf('anyStatus'),
            options: ORDER_STATUSES.map((status) => ({ value: status, label: statuses(status) })),
          },
          {
            kind: 'select',
            name: 'overdue',
            label: tf('overdue'),
            value: filter.overdue ?? '',
            anyLabel: tf('allOrders'),
            options: OVERDUE_FILTERS.map((kind) => ({
              value: kind,
              label: tf(`overdueKinds.${kind}`),
            })),
          },
          {
            kind: 'input',
            name: 'number',
            label: tf('number'),
            value: filter.number ?? '',
            type: 'text',
            ltr: true,
            pattern: '[0-9]{1,18}(-[0-9]{1,4})?',
            placeholder: '1042-1',
          },
          {
            kind: 'input',
            name: 'placedFrom',
            label: tf('placedFrom'),
            value: filter.placedFrom ?? '',
            type: 'date',
            ltr: true,
          },
          {
            kind: 'input',
            name: 'placedTo',
            label: tf('placedTo'),
            value: filter.placedTo ?? '',
            type: 'date',
            ltr: true,
          },
        ]}
      />
      {narrowed && (
        <p className="text-body-sm text-muted-foreground">
          {t('narrowed')}{' '}
          <Link
            href={deskOrdersHref(path, withoutParties(filter))}
            className="text-primary hover:underline"
          >
            {t('showAll')}
          </Link>
        </p>
      )}
      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-body-sm text-muted-foreground">
          {isFiltered(filter) ? t('emptyFiltered') : t('empty')}
        </p>
      ) : (
        <OrderList
          orders={items}
          locale={locale}
          show="both"
          orderHref={(order) => deskOrderPath(order.id)}
        />
      )}
      {nextCursor !== null && (
        <p>
          <Link
            href={deskOrdersHref(path, filter, nextCursor)}
            className={buttonVariants({ variant: 'outline' })}
          >
            {tf('more')}
          </Link>
        </p>
      )}
    </>
  );
}
