import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { FilterForm } from '@/components/forms/filter-form';
import { OrderList } from '@/components/orders/order-list';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { loadMyOrders } from '@/lib/orders/desk-server';
import {
  deskOrderFilterFrom,
  deskOrdersHref,
  ORDER_STATUSES,
  OVERDUE_FILTERS,
} from '@/lib/orders/forms';
import { myOrderPath, myOrdersPath } from '@/lib/seller/forms';

interface PageProps {
  params: Promise<{ locale: string; sellerId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'seller.orders' });
  return { title: t('title') };
}

/**
 * The store's orders, newest first: new ones to accept, accepted ones to ship, shipped ones to
 * deliver. The late ones carry a flag, and the filter finds them.
 */
export default async function MyOrdersPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const { sellerId } = await params;
  const query = deskOrderFilterFrom(await searchParams);
  // The store's list filters by status and lateness only.
  const filter = {
    ...(query.status !== undefined && { status: query.status }),
    ...(query.overdue !== undefined && { overdue: query.overdue }),
    ...(query.cursor !== undefined && { cursor: query.cursor }),
  };
  const path = myOrdersPath(sellerId);
  const [{ items, nextCursor }, t, tf, statuses] = await Promise.all([
    loadMyOrders(locale, sellerId, filter),
    getTranslations('seller.orders'),
    getTranslations('orderDesk.filters'),
    getTranslations('buyer.orderStatuses'),
  ]);

  return (
    <>
      <div>
        <h2 className="text-h2">{t('title')}</h2>
        <p className="mt-1 max-w-prose text-body-sm text-muted-foreground">{t('intro')}</p>
      </div>
      <FilterForm
        path={path}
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
        ]}
      />
      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-body-sm text-muted-foreground">
          {filter.status === undefined && filter.overdue === undefined
            ? t('empty')
            : t('emptyFiltered')}
        </p>
      ) : (
        <OrderList
          orders={items}
          locale={locale}
          show="buyer"
          orderHref={(order) => myOrderPath(sellerId, order.id)}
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
