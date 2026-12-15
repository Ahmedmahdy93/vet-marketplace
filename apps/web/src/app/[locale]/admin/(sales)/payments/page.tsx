import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { FilterForm } from '@/components/forms/filter-form';
import { PaymentList } from '@/components/orders/payment-list';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { loadDeskPayments } from '@/lib/orders/desk-server';
import {
  deskOrderPath,
  deskPaymentsPath,
  isFiltered,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  paymentFilterFrom,
  paymentsHref,
} from '@/lib/orders/forms';

interface PageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'admin.payments' });
  return { title: t('title') };
}

/**
 * The payments desk: every order's payment, newest first. Staff work the platform store's own
 * payments (transfers to check, cash to confirm, refunds) and follow the sellers' ones.
 */
export default async function DeskPaymentsPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const filter = paymentFilterFrom(await searchParams);
  const path = deskPaymentsPath();
  const [{ items, nextCursor }, t, tf, statuses, methodNames] = await Promise.all([
    loadDeskPayments(locale, filter),
    getTranslations('admin.payments'),
    getTranslations('orderDesk.filters'),
    getTranslations('buyer.paymentStatuses'),
    getTranslations('buyer.paymentMethods'),
  ]);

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
            options: PAYMENT_STATUSES.map((status) => ({ value: status, label: statuses(status) })),
          },
          {
            kind: 'select',
            name: 'method',
            label: tf('method'),
            value: filter.method ?? '',
            anyLabel: tf('anyMethod'),
            options: PAYMENT_METHODS.map((method) => ({
              value: method,
              label: methodNames(method),
            })),
          },
          {
            kind: 'select',
            name: 'proofSubmitted',
            label: tf('proofs'),
            value: filter.proofSubmitted ?? '',
            anyLabel: tf('allPayments'),
            options: [
              { value: 'true', label: tf('proofWaiting') },
              { value: 'false', label: tf('noProofWaiting') },
            ],
          },
          {
            kind: 'select',
            name: 'ownStock',
            label: tf('store'),
            value: filter.ownStock ?? '',
            anyLabel: tf('anyStore'),
            options: [
              { value: 'true', label: tf('ownStock') },
              { value: 'false', label: tf('marketplace') },
            ],
          },
        ]}
      />
      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-body-sm text-muted-foreground">
          {isFiltered(filter) ? t('emptyFiltered') : t('empty')}
        </p>
      ) : (
        <PaymentList
          payments={items}
          locale={locale}
          showOwnStock
          orderHref={(payment) => deskOrderPath(payment.orderId)}
        />
      )}
      {nextCursor !== null && (
        <p>
          <Link
            href={paymentsHref(path, filter, nextCursor)}
            className={buttonVariants({ variant: 'outline' })}
          >
            {tf('more')}
          </Link>
        </p>
      )}
    </>
  );
}
