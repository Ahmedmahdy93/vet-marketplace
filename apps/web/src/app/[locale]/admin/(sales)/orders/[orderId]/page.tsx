import { AlarmClock, Smartphone } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ActionButton } from '@/components/forms/action-button';
import { RefundForm, RejectProofForm, StaffStatusForm } from '@/components/orders/desk-forms';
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
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import {
  changeOrderStatus,
  confirmDeskPayment,
  refundDeskPayment,
  rejectDeskProof,
} from '@/lib/orders/desk-actions';
import { loadDeskOrder, loadDeskOrderPayment } from '@/lib/orders/desk-server';
import {
  deskInvoicePath,
  deskOrdersHref,
  deskOrdersPath,
  deskProofPath,
  hasInvoice,
  stepsOf,
} from '@/lib/orders/forms';
import { loadRegions } from '@/lib/region/server';
import { sellerPath } from '@/lib/sellers/forms';

interface PageProps {
  params: Promise<{ locale: string; orderId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const { orderId } = await params;
  const [order, t] = await Promise.all([
    loadDeskOrder(locale, orderId),
    getTranslations({ locale, namespace: 'orderParts' }),
  ]);
  return { title: t('title', { number: order.number }) };
}

/**
 * One order as staff see it: any step the order may take next, always with a reason the history
 * and the audit log keep; the lines with their commission; the payment, which staff confirm,
 * check or refund only for the platform's own store; delivery and history.
 */
export default async function DeskOrderPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const { orderId } = await params;
  const [order, payment, regions, t, tParts] = await Promise.all([
    loadDeskOrder(locale, orderId),
    loadDeskOrderPayment(locale, orderId),
    loadRegions(locale),
    getTranslations('admin.orders'),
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
        backHref={deskOrdersPath()}
        backLabel={t('back')}
        invoiceHref={hasInvoice(order.status) ? deskInvoicePath(order.id) : undefined}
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
      <p className="text-body-sm text-muted-foreground">
        <Link
          href={deskOrdersHref(deskOrdersPath(), { organizationId: order.organizationId })}
          className="text-primary hover:underline"
          dir="auto"
        >
          {order.organizationName}
        </Link>
        {' → '}
        <Link href={sellerPath(order.sellerId)} className="text-primary hover:underline" dir="auto">
          {order.sellerName}
        </Link>
      </p>

      <section aria-labelledby="order-steps" className="space-y-4 rounded-xl border bg-card p-4">
        <div>
          <h3 id="order-steps" className="text-h3">
            {t('steps')}
          </h3>
          <p className="text-body-sm text-muted-foreground">{t('stepsIntro')}</p>
        </div>
        {order.awaitingPayment && (
          <Alert variant="warning" icon={<Smartphone />}>
            <AlertDescription>{t('awaitingPayment')}</AlertDescription>
          </Alert>
        )}
        {steps.length === 0 ? (
          <p className="text-body-sm text-muted-foreground">{t('nothingToDo')}</p>
        ) : (
          <StaffStatusForm
            steps={steps}
            version={order.version}
            action={changeOrderStatus.bind(null, locale, order.id)}
          />
        )}
      </section>

      <OrderLines order={order} locale={locale} showCommission />

      <PaymentOverview
        payment={payment}
        proofHref={(proof) => deskProofPath(order.id, proof.id)}
        proofActions={(proof) =>
          canRejectProof && proof.status === 'submitted' ? (
            <RejectProofForm action={rejectDeskProof.bind(null, locale, order.id, proof.id)} />
          ) : null
        }
      >
        <PaymentFacts payment={payment} locale={locale} />
        {!payment.sellerIsPlatform && (
          <p className="text-body-sm text-muted-foreground">{t('sellerPayment')}</p>
        )}
        {canConfirm && (
          <ActionButton
            action={confirmDeskPayment.bind(null, locale, order.id, payment.version)}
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
              action={refundDeskPayment.bind(null, locale, order.id)}
            />
          </div>
        )}
      </PaymentOverview>

      <OrderDelivery order={order} regionName={regionName} buyerName={order.organizationName} />
      <OrderHistory order={order} audience="staff" />
    </>
  );
}
