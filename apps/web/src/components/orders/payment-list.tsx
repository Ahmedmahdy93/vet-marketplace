import { FileCheck } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { price } from '@/lib/money';
import type { Payment } from '@/lib/orders/server';
import { PaymentStatusBadge } from './status-badges';

interface PaymentListProps {
  payments: readonly Payment[];
  locale: Locale;
  /** The order page each payment is worked from. */
  orderHref: (payment: Payment) => string;
  /** Staff see which payments are the platform store's own. */
  showOwnStock?: boolean;
}

/** The rows of the store's and staff's payment lists, with proofs waiting for review flagged. */
export function PaymentList({
  payments,
  locale,
  orderHref,
  showOwnStock = false,
}: PaymentListProps) {
  const t = useTranslations('orderDesk.payment');
  const parts = useTranslations('orderParts');
  const methods = useTranslations('buyer.paymentMethods');
  const format = useFormatter();
  return (
    <ul className="divide-y rounded-xl border bg-card">
      {payments.map((payment) => {
        const waiting = payment.proofs.some((proof) => proof.status === 'submitted');
        return (
          <li
            key={payment.id}
            className="flex flex-wrap items-center justify-between gap-3 p-4 text-card-foreground"
          >
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Link href={orderHref(payment)} className="text-title hover:underline">
                  {parts('title', { number: payment.orderNumber })}
                </Link>
                <PaymentStatusBadge status={payment.status} />
                {waiting && (
                  <Badge variant="warning">
                    <FileCheck aria-hidden="true" />
                    {t('proofWaiting')}
                  </Badge>
                )}
                {showOwnStock && payment.sellerIsPlatform && (
                  <Badge variant="outline">{t('ownStock')}</Badge>
                )}
              </div>
              <p className="text-body-sm text-muted-foreground">
                {methods(payment.method)} · {format.dateTime(new Date(payment.createdAt), 'short')}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <p className="text-title">
                <bdi>{price(payment.amount, locale)}</bdi>
              </p>
              <Link
                href={orderHref(payment)}
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
              >
                {parts('open')}
              </Link>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
