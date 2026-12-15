import { Banknote, Smartphone } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { FilterForm } from '@/components/forms/filter-form';
import { InstapayForm } from '@/components/orders/desk-forms';
import { PaymentList } from '@/components/orders/payment-list';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { setMyInstapay } from '@/lib/orders/desk-actions';
import { loadMyPaymentMethods, loadMyPayments } from '@/lib/orders/desk-server';
import {
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  paymentFilterFrom,
  paymentsHref,
} from '@/lib/orders/forms';
import { canManage, myOrderPath, myPaymentsPath } from '@/lib/seller/forms';
import { loadMySeller } from '@/lib/seller/server';

interface PageProps {
  params: Promise<{ locale: string; sellerId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'seller.payments' });
  return { title: t('title') };
}

/**
 * How buyers pay the store (cash on delivery always, InstaPay to the address the owners set) and
 * every payment, with the transfers whose proofs wait for the team's check flagged.
 */
export default async function MyPaymentsPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const { sellerId } = await params;
  const query = paymentFilterFrom(await searchParams);
  // The store's list filters by status, method and proofs waiting.
  const filter = {
    ...(query.status !== undefined && { status: query.status }),
    ...(query.method !== undefined && { method: query.method }),
    ...(query.proofSubmitted !== undefined && { proofSubmitted: query.proofSubmitted }),
    ...(query.cursor !== undefined && { cursor: query.cursor }),
  };
  const path = myPaymentsPath(sellerId);
  const [seller, methods, { items, nextCursor }, t, tf, statuses, methodNames] = await Promise.all([
    loadMySeller(locale, sellerId),
    loadMyPaymentMethods(locale, sellerId),
    loadMyPayments(locale, sellerId, filter),
    getTranslations('seller.payments'),
    getTranslations('orderDesk.filters'),
    getTranslations('buyer.paymentStatuses'),
    getTranslations('buyer.paymentMethods'),
  ]);
  const { instapay } = methods;

  return (
    <>
      <div>
        <h2 className="text-h2">{t('title')}</h2>
        <p className="mt-1 max-w-prose text-body-sm text-muted-foreground">{t('intro')}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t('methods.title')}</CardTitle>
          <CardDescription>{t('methods.intro')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="flex items-center gap-2 text-body">
            <Banknote aria-hidden="true" className="size-5 text-muted-foreground" />
            {t('methods.cod')}
          </p>
          <div className="space-y-3">
            <p className="flex items-center gap-2 text-body">
              <Smartphone aria-hidden="true" className="size-5 text-muted-foreground" />
              {instapay.address === null ? (
                t('methods.instapayOff')
              ) : (
                <>
                  {t('methods.instapayOn')}{' '}
                  <span dir="ltr" className="font-medium">
                    {instapay.address}
                  </span>
                </>
              )}
            </p>
            {canManage(seller) ? (
              <InstapayForm
                address={instapay.address}
                version={instapay.version}
                action={setMyInstapay.bind(null, locale, seller.id)}
              />
            ) : (
              <p className="text-body-sm text-muted-foreground">{t('methods.ownersOnly')}</p>
            )}
          </div>
        </CardContent>
      </Card>

      <FilterForm
        path={path}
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
        ]}
      />
      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-body-sm text-muted-foreground">
          {t('empty')}
        </p>
      ) : (
        <PaymentList
          payments={items}
          locale={locale}
          orderHref={(payment) => myOrderPath(seller.id, payment.orderId)}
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
