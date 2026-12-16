import { Smartphone } from 'lucide-react';
import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { ActionButton } from '@/components/forms/action-button';
import { CancelOrderForm, ProofForm } from '@/components/orders/order-forms';
import {
  OrderDelivery,
  OrderHeading,
  OrderHistory,
  OrderLines,
  PaymentOverview,
} from '@/components/orders/order-sections';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import {
  CLAIMABLE_ORDER_STATUS,
  claimablePacks,
  claimInProgress,
  claimPath,
  newClaimHref,
} from '@/lib/claims/forms';
import { loadOrderClaims } from '@/lib/claims/server';
import { price } from '@/lib/money';
import { cancelOrder, reorder, requestProofUpload, sendProof } from '@/lib/orders/actions';
import { buyerProofPath, hasInvoice, invoicePath, ordersPath } from '@/lib/orders/forms';
import { loadOrder, loadOrderPayment } from '@/lib/orders/server';
import { loadRegions } from '@/lib/organizations/server';

interface PageProps {
  params: Promise<{ locale: string; organizationId: string; orderId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const { organizationId, orderId } = await params;
  const [order, t] = await Promise.all([
    loadOrder(locale, organizationId, orderId),
    getTranslations({ locale, namespace: 'orderParts' }),
  ]);
  return { title: t('title', { number: order.number }) };
}

/**
 * One order as the buyer follows it: what was bought at which price, where it goes, each step
 * the store or staff took and why, the shipment, and the payment, with the InstaPay transfer's
 * details and proofs. The buyer cancels before it ships, or orders the same again.
 */
export default async function OrderPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const { organizationId, orderId } = await params;
  const [order, payment, regions, t, claimStatuses, format] = await Promise.all([
    loadOrder(locale, organizationId, orderId),
    loadOrderPayment(locale, organizationId, orderId),
    loadRegions(locale),
    getTranslations('buyer.order'),
    getTranslations('claims.statuses'),
    getFormatter(),
  ]);
  const regionName = regions.find((region) => region.code === order.shipTo.regionCode)?.name;
  const canCancel = order.nextStatuses.includes('cancelled');
  const canSendProof = payment.nextActions.includes('submit_proof');
  // Packs that arrived defective or expired are claimed per line while the order is delivered;
  // the claims stay linked from their lines once it closes.
  const canClaim = order.status === CLAIMABLE_ORDER_STATUS;
  const claims =
    canClaim || order.status === 'closed'
      ? await loadOrderClaims(locale, organizationId, orderId)
      : [];
  const lineClaims = (line: (typeof order.lines)[number]) => {
    const own = claims.filter((claim) => claim.orderLineId === line.id);
    const report =
      canClaim &&
      !claimInProgress(claims, line.id) &&
      claimablePacks(line.quantity, claims, line.id) > 0;
    if (own.length === 0 && !report) return null;
    return (
      <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-body-sm">
        {own.map((claim) => (
          <Link
            key={claim.id}
            href={claimPath(organizationId, claim.id)}
            className="text-primary underline-offset-4 hover:underline"
          >
            {t('claims.link', { number: claim.number, status: claimStatuses(claim.status) })}
          </Link>
        ))}
        {report && (
          <Link
            href={newClaimHref(organizationId, order.id, line.id)}
            className="text-primary underline-offset-4 hover:underline"
          >
            {t('claims.report')}
          </Link>
        )}
      </p>
    );
  };

  return (
    <>
      <OrderHeading
        order={order}
        backHref={ordersPath(organizationId)}
        backLabel={t('back')}
        invoiceHref={hasInvoice(order.status) ? invoicePath(organizationId, order.id) : undefined}
      />
      {canClaim && <p className="text-body-sm text-muted-foreground">{t('claims.hint')}</p>}
      <OrderLines order={order} locale={locale} lineExtra={lineClaims} />

      <PaymentOverview
        payment={payment}
        proofHref={(proof) => buyerProofPath(organizationId, order.id, proof.id)}
      >
        {payment.method === 'instapay' &&
          payment.instapayAddress !== null &&
          payment.status === 'pending' && (
            <Alert variant="warning" icon={<Smartphone />}>
              <AlertDescription>
                {t.rich('payment.transfer', {
                  amount: price(payment.amount, locale),
                  address: payment.instapayAddress,
                  strong: (chunks) => (
                    <strong className="font-semibold">
                      <bdi>{chunks}</bdi>
                    </strong>
                  ),
                  ltr: (chunks) => (
                    <strong dir="ltr" className="font-semibold">
                      {chunks}
                    </strong>
                  ),
                })}
              </AlertDescription>
            </Alert>
          )}
        {payment.method === 'cod' && payment.status === 'pending' && (
          <p className="text-body-sm text-muted-foreground">
            <bdi>{t('payment.cash', { amount: price(payment.amount, locale) })}</bdi>
          </p>
        )}
        {payment.status === 'refund_due' && (
          <p className="text-body-sm">
            <bdi>{t('payment.refundDue', { amount: price(payment.amount, locale) })}</bdi>
          </p>
        )}
        {payment.status === 'refunded' && payment.refundedAt !== null && (
          <p className="text-body-sm">
            {payment.refundReference === null
              ? t('payment.refunded', {
                  date: format.dateTime(new Date(payment.refundedAt), 'short'),
                })
              : t('payment.refundedWithReference', {
                  date: format.dateTime(new Date(payment.refundedAt), 'short'),
                  reference: payment.refundReference,
                })}
          </p>
        )}
        {canSendProof && (
          <div className="space-y-3 border-t pt-4">
            <h4 className="text-title">{t('proof.title')}</h4>
            <p className="text-body-sm text-muted-foreground">{t('proof.intro')}</p>
            <ProofForm
              idempotencyKey={crypto.randomUUID()}
              requestUpload={requestProofUpload.bind(null, locale)}
              action={sendProof.bind(null, locale, organizationId, order.id)}
            />
          </div>
        )}
      </PaymentOverview>

      <OrderDelivery order={order} regionName={regionName} />
      <OrderHistory order={order} audience="buyer" />

      <section aria-labelledby="order-actions" className="space-y-4 rounded-xl border bg-card p-4">
        <h3 id="order-actions" className="text-h3">
          {t('actions')}
        </h3>
        <div className="space-y-2">
          <p className="text-body-sm text-muted-foreground">{t('reorderHint')}</p>
          <ActionButton
            variant="outline"
            action={reorder.bind(null, locale, organizationId, order.id)}
          >
            {t('reorder')}
          </ActionButton>
        </div>
        {canCancel && (
          <div className="space-y-2 border-t pt-4">
            <h4 className="text-title">{t('cancel.title')}</h4>
            <CancelOrderForm
              version={order.version}
              action={cancelOrder.bind(null, locale, organizationId, order.id)}
            />
          </div>
        )}
      </section>
    </>
  );
}
