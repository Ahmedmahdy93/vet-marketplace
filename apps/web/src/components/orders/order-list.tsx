import { AlarmClock } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { price } from '@/lib/money';
import type { OrderSummary } from '@/lib/orders/server';
import { OrderStatusBadge } from './status-badges';

interface OrderListProps {
  orders: readonly OrderSummary[];
  locale: Locale;
  /** Where each order opens. */
  orderHref: (order: OrderSummary) => string;
  /** The other side of the order: the buyer for the store, both for staff. */
  show: 'buyer' | 'both';
}

/** The rows of the store's and staff's order lists, with the late ones flagged. */
export function OrderList({ orders, locale, orderHref, show }: OrderListProps) {
  const t = useTranslations('orderParts');
  const methods = useTranslations('buyer.paymentMethods');
  const format = useFormatter();
  return (
    <ul className="divide-y rounded-xl border bg-card">
      {orders.map((order) => (
        <li
          key={order.id}
          className="flex flex-wrap items-center justify-between gap-3 p-4 text-card-foreground"
        >
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Link href={orderHref(order)} className="text-title hover:underline">
                {t('title', { number: order.number })}
              </Link>
              <OrderStatusBadge status={order.status} />
              {order.overdue !== undefined && order.overdue !== null && (
                <Badge variant="destructive">
                  <AlarmClock aria-hidden="true" />
                  {t(`overdue.${order.overdue.kind}`)}
                </Badge>
              )}
            </div>
            <p className="text-body-sm text-muted-foreground">
              <span dir="auto">{order.organizationName}</span>
              {show === 'both' && (
                <>
                  {' → '}
                  <span dir="auto">{order.sellerName}</span>
                </>
              )}
              {' · '}
              {t('placedOn', { date: format.dateTime(new Date(order.placedAt), 'short') })}
              {' · '}
              {methods(order.paymentMethod)}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <p className="text-title">
              <bdi>{price(order.totals.totalDue, locale)}</bdi>
            </p>
            <Link
              href={orderHref(order)}
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              {t('open')}
            </Link>
          </div>
        </li>
      ))}
    </ul>
  );
}
