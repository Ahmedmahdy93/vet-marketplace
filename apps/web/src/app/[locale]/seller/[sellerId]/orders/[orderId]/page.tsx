import { AlarmClock, Smartphone } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ActionButton } from '@/components/forms/action-button';
import { RefundForm, RejectProofForm, StepForm } from '@/components/orders/desk-forms';
import {
  OrderDelivery,
  OrderHeading,
  OrderHistory,
  OrderLines,
  PaymentFacts,
  PaymentOverview,
} from '@/components/orders/order-sections';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { resolveLocale } from '@/i18n/server';
import {
  confirmMyPayment,
  refundMyPayment,
  rejectMyProof,
  takeOrderStep,
} from '@/lib/orders/desk-actions';
import { loadMyOrder, loadMyOrderPayment } from '@/lib/orders/desk-server';
import { hasInvoice, stepNeedsReason, stepsOf } from '@/lib/orders/forms';
import { loadRegions } from '@/lib/organizations/server';
import { myInvoicePath, myOrdersPath, myProofPath } from '@/lib/seller/forms';

interface PageProps {
  params: Promise<{ locale: string; sellerId: string; orderId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const { sellerId, orderId } = await params;
  const [order, t] = await Promise.all([
    loadMyOrder(locale, sellerId, orderId),
    getTranslations({ locale, namespace: 'orderParts' }),
  ]);
  return { title: t('title', { number: order.number }) };
}

/**
 * One order as the store's team works it: the step to take now (accept or reject, ship, deliver
 * or record a failed delivery, cancel), the lines with the commission frozen at checkout, the
 * payment with the buyer's proofs to check, where it goes, and its history.
 */
export default async function MyOrderPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const { sellerId, orderId } = await params;
  const [order, payment, regions, t, tParts] = await Promise.all([
    loadMyOrder(locale, sellerId, orderId),
    loadMyOrderPayment(locale, sellerId, orderId),
    loadRegions(locale),
    getTranslations('seller.orders'),
    getTranslations('orderParts'),
  ]);
  const regionName = regions.find((region) => region.code === order.shipTo.regionCode)?.name;
  const steps = stepsOf(order.nextStatuses);
  const canConfirm = payment.nextActions.includes('confirm');
  const canRejectProof = payment.nextActions.includes('reject_proof');
  const canRefund = payment.nextActions.includes('refund');

  return (
    <>
      <OrderHeading
        order={order}
        backHref={myOrdersPath(sellerId)}
        backLabel={t('back')}
        invoiceHref={hasInvoice(order.status) ? myInvoicePath(sellerId, order.id) : undefined}
        extra={
          order.overdue !== undefined &&
          order.overdue !== null && (
            <Badge variant="destructive">
              <AlarmClock aria-hidden="true" />
              {tParts(`overdue.${order.overdue.kind}`)}
            </Badge>
          )
        }
      />

      <section aria-labelledby="order-steps" className="space-y-4 rounded-xl border bg-card p-4">
        <h3 id="order-steps" className="text-h3">
          {t('next')}
        </h3>
        {order.awaitingPayment && (
          <Alert variant="warning" icon={<Smartphone />}>
            <AlertDescription>{t('awaitingPayment')}</AlertDescription>
          </Alert>
        )}
        {steps.length === 0 ? (
          <p className="text-body-sm text-muted-foreground">{t('nothingToDo')}</p>
        ) : (
          <div className="divide-y">
            {steps.map((status) => (
              <div key={status} className="py-4 first:pt-0 last:pb-0">
                <StepForm
                  status={status}
                  version={order.version}
                  needsReason={stepNeedsReason(status)}
                  action={takeOrderStep.bind(null, locale, sellerId, order.id, status)}
                />
              </div>
            ))}
          </div>
        )}
      </section>

      <OrderLines order={order} locale={locale} showCommission />

      <PaymentOverview
        payment={payment}
        proofHref={(proof) => myProofPath(sellerId, order.id, proof.id)}
        proofActions={(proof) =>
          canRejectProof && proof.status === 'submitted' ? (
            <RejectProofForm
              action={rejectMyProof.bind(null, locale, sellerId, order.id, proof.id)}
            />
          ) : null
        }
      >
        <PaymentFacts payment={payment} locale={locale} />
        {canConfirm && (
          <ActionButton
            action={confirmMyPayment.bind(null, locale, sellerId, order.id, payment.version)}
            confirmMessage={t('confirmPaymentQuestion')}
          >
            {t('confirmPayment')}
          </ActionButton>
        )}
        {canRefund && (
          <div className="space-y-2 border-t pt-4">
            <h4 className="text-title">{t('refundTitle')}</h4>
            <RefundForm
              version={payment.version}
              action={refundMyPayment.bind(null, locale, sellerId, order.id)}
            />
          </div>
        )}
      </PaymentOverview>

      <OrderDelivery order={order} regionName={regionName} buyerName={order.organizationName} />
      <OrderHistory order={order} audience="seller" />
    </>
  );
}
