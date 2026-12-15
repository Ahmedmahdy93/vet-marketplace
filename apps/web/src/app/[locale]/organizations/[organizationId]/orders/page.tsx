import { CircleCheck } from 'lucide-react';
import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { FilterForm } from '@/components/forms/filter-form';
import { OrderStatusBadge } from '@/components/orders/status-badges';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { price } from '@/lib/money';
import {
  ORDER_STATUSES,
  orderFilterFrom,
  orderPath,
  ordersHref,
  ordersPath,
  placedFrom,
} from '@/lib/orders/forms';
import { loadOrders } from '@/lib/orders/server';

interface PageProps {
  params: Promise<{ locale: string; organizationId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'buyer.orders' });
  return { title: t('title') };
}

/**
 * The organization's orders, newest first: one per seller of each checkout. Right after a checkout
 * the page says what was placed and how InstaPay orders are paid.
 */
export default async function OrdersPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const { organizationId } = await params;
  const query = await searchParams;
  const filter = orderFilterFrom(query);
  const placed = placedFrom(query);
  const [{ items, nextCursor }, t, methods, statuses, format] = await Promise.all([
    loadOrders(locale, organizationId, filter),
    getTranslations('buyer.orders'),
    getTranslations('buyer.paymentMethods'),
    getTranslations('buyer.orderStatuses'),
    getFormatter(),
  ]);
  const justPlaced =
    placed === undefined ? [] : items.filter((order) => order.number.startsWith(`${placed}-`));

  return (
    <>
      <div>
        <h2 className="text-h2">{t('title')}</h2>
        <p className="mt-1 text-body-sm text-muted-foreground">{t('intro')}</p>
      </div>
      {placed !== undefined && (
        <Alert variant="success" icon={<CircleCheck />}>
          <AlertTitle>{t('placed.title', { number: placed })}</AlertTitle>
          <AlertDescription>
            {t('placed.text', { count: Math.max(justPlaced.length, 1) })}
            {justPlaced.some((order) => order.paymentMethod === 'instapay') && (
              <> {t('placed.instapay')}</>
            )}
          </AlertDescription>
        </Alert>
      )}
      <FilterForm
        path={ordersPath(organizationId)}
        fields={[
          {
            kind: 'select',
            name: 'status',
            label: t('filters.status'),
            value: filter.status ?? '',
            anyLabel: t('filters.anyStatus'),
            options: ORDER_STATUSES.map((status) => ({ value: status, label: statuses(status) })),
          },
        ]}
      />
      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-body-sm text-muted-foreground">
          {filter.status === undefined ? t('empty') : t('emptyFiltered')}
        </p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {items.map((order) => (
            <li
              key={order.id}
              className="flex flex-wrap items-center justify-between gap-3 p-4 text-card-foreground"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={orderPath(organizationId, order.id)}
                    className="text-title hover:underline"
                  >
                    {t('number', { number: order.number })}
                  </Link>
                  <OrderStatusBadge status={order.status} />
                </div>
                <p className="text-body-sm text-muted-foreground">
                  {order.sellerName} ·{' '}
                  {t('placedOn', { date: format.dateTime(new Date(order.placedAt), 'short') })} ·{' '}
                  {methods(order.paymentMethod)}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <p className="text-title">
                  <bdi>{price(order.totals.totalDue, locale)}</bdi>
                </p>
                <Link
                  href={orderPath(organizationId, order.id)}
                  className={buttonVariants({ variant: 'outline', size: 'sm' })}
                >
                  {t('open')}
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
      {nextCursor !== null && (
        <p>
          <Link
            href={ordersHref(organizationId, filter, nextCursor)}
            className={buttonVariants({ variant: 'outline' })}
          >
            {t('more')}
          </Link>
        </p>
      )}
    </>
  );
}
