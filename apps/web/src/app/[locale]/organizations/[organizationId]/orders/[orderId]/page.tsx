import { Banknote, Smartphone } from 'lucide-react';
import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { DetailItem } from '@/components/detail-item';
import { ActionButton } from '@/components/forms/action-button';
import { CancelOrderForm, ProofForm } from '@/components/orders/order-forms';
import {
  OrderStatusBadge,
  PaymentStatusBadge,
  ProofStatusBadge,
} from '@/components/orders/status-badges';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { isZeroAmount, price } from '@/lib/money';
import { cancelOrder, reorder, requestProofUpload, sendProof } from '@/lib/orders/actions';
import { ordersPath } from '@/lib/orders/forms';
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
    getTranslations({ locale, namespace: 'buyer.orders' }),
  ]);
  return { title: t('number', { number: order.number }) };
}

/**
 * One order as the buyer follows it: what was bought at which price, where it goes, each step
 * the store or staff took and why, the shipment, and the payment, with the InstaPay transfer's
 * details and proofs. The buyer cancels before it ships, or orders the same again.
 */
export default async function OrderPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const { organizationId, orderId } = await params;
  const [order, payment, regions, t, statuses, actors, methods, format] = await Promise.all([
    loadOrder(locale, organizationId, orderId),
    loadOrderPayment(locale, organizationId, orderId),
    loadRegions(locale),
    getTranslations('buyer.order'),
    getTranslations('buyer.orderStatuses'),
    getTranslations('buyer.order.actors'),
    getTranslations('buyer.paymentMethods'),
    getFormatter(),
  ]);
  const regionName = regions.find((region) => region.code === order.shipTo.regionCode)?.name;
  const canCancel = order.nextStatuses.includes('cancelled');
  const canSendProof = payment.nextActions.includes('submit_proof');

  return (
    <>
      <div className="space-y-1">
        <p className="text-body-sm">
          <Link
            href={ordersPath(organizationId)}
            className="text-primary underline-offset-4 hover:underline"
          >
            {t('back')}
          </Link>
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-h2">{t('title', { number: order.number })}</h2>
          <OrderStatusBadge status={order.status} />
        </div>
        <p className="text-body-sm text-muted-foreground">
          {order.sellerName} ·{' '}
          {t('placedOn', { date: format.dateTime(new Date(order.placedAt), 'long') })}
        </p>
      </div>

      <section aria-labelledby="order-lines" className="rounded-xl border bg-card">
        <h3 id="order-lines" className="border-b p-4 text-h3">
          {t('lines')}
        </h3>
        <ul className="divide-y">
          {order.lines.map((line) => (
            <li key={line.id} className="flex flex-wrap items-start justify-between gap-3 p-4">
              <div className="min-w-0">
                <p className="text-title" lang={line.language}>
                  {line.productName}
                </p>
                <p className="text-body-sm text-muted-foreground">
                  <bdi>
                    {t('quantityAt', {
                      count: line.quantity,
                      n: format.number(line.quantity, 'integer'),
                      price: price(line.unitPrice, locale),
                    })}
                  </bdi>
                  {line.packQuantity !== null && line.packUnit !== null && (
                    <>
                      {' · '}
                      <bdi>
                        {format.number(line.packQuantity, 'integer')} {line.packUnit}
                      </bdi>
                    </>
                  )}
                </p>
              </div>
              <p className="text-title">
                <bdi>{price(line.lineTotal, locale)}</bdi>
              </p>
            </li>
          ))}
        </ul>
        <dl className="space-y-1 border-t p-4 text-body-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-muted-foreground">{t('linesTotal')}</dt>
            <dd>
              <bdi>{price(order.totals.linesTotal, locale)}</bdi>
            </dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-muted-foreground">{t('deliveryFee')}</dt>
            <dd>
              <bdi>{price(order.totals.deliveryFee, locale)}</bdi>
            </dd>
          </div>
          {!isZeroAmount(order.totals.roundingAmount) && (
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">{t('rounding')}</dt>
              <dd>
                <bdi>{price(order.totals.roundingAmount, locale)}</bdi>
              </dd>
            </div>
          )}
          <div className="flex justify-between gap-4 text-title">
            <dt>{t('totalDue')}</dt>
            <dd>
              <bdi>{price(order.totals.totalDue, locale)}</bdi>
            </dd>
          </div>
        </dl>
      </section>

      <section aria-labelledby="order-payment" className="space-y-4 rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-center gap-3">
          <h3 id="order-payment" className="text-h3">
            {t('payment.title')}
          </h3>
          <PaymentStatusBadge status={payment.status} />
        </div>
        <p className="flex items-center gap-2 text-body">
          {payment.method === 'cod' ? (
            <Banknote aria-hidden="true" className="size-5 text-muted-foreground" />
          ) : (
            <Smartphone aria-hidden="true" className="size-5 text-muted-foreground" />
          )}
          {methods(payment.method)}
        </p>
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
        {payment.proofs.length > 0 && (
          <div className="space-y-2">
            <h4 className="text-title">{t('proof.list')}</h4>
            <ul className="divide-y rounded-lg border">
              {payment.proofs.map((proof) => (
                <li key={proof.id} className="space-y-1 p-3 text-body-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <ProofStatusBadge status={proof.status} />
                    <span className="text-muted-foreground">
                      {format.dateTime(new Date(proof.createdAt), 'long')}
                    </span>
                  </div>
                  {proof.reference !== null && (
                    <p>
                      {t('proof.referenceIs')}{' '}
                      <span dir="ltr" className="text-code">
                        {proof.reference}
                      </span>
                    </p>
                  )}
                  {proof.file !== null && <p>{t('proof.fileAttached')}</p>}
                  {proof.rejectionReason !== null && (
                    <p className="text-destructive" dir="auto">
                      {t('proof.rejected', { reason: proof.rejectionReason })}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </div>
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
      </section>

      <section aria-labelledby="order-delivery" className="space-y-3 rounded-xl border bg-card p-4">
        <h3 id="order-delivery" className="text-h3">
          {t('delivery')}
        </h3>
        <dl className="space-y-3">
          <DetailItem label={t('shipTo')}>
            <span dir="auto">
              {[order.shipTo.addressLine, order.shipTo.city, regionName]
                .filter((part) => part !== undefined && part !== '')
                .join('، ')}
            </span>
          </DetailItem>
          <DetailItem label={t('contact')}>
            <span dir="auto">{order.shipTo.contactName}</span> ·{' '}
            <span dir="ltr">{order.shipTo.phone}</span>
          </DetailItem>
          {order.shipment !== null && (
            <DetailItem label={t('shipment')}>
              {t('shippedOn', {
                date: format.dateTime(new Date(order.shipment.shippedAt), 'long'),
              })}
              {order.shipment.courierName !== null && (
                <>
                  {' · '}
                  <span dir="auto">{order.shipment.courierName}</span>
                </>
              )}
              {order.shipment.trackingNumber !== null && (
                <>
                  {' · '}
                  {t('tracking')}{' '}
                  <span dir="ltr" className="text-code">
                    {order.shipment.trackingNumber}
                  </span>
                </>
              )}
            </DetailItem>
          )}
        </dl>
      </section>

      <section aria-labelledby="order-history" className="space-y-3 rounded-xl border bg-card p-4">
        <h3 id="order-history" className="text-h3">
          {t('history')}
        </h3>
        <ol className="space-y-3 border-s ps-4">
          {order.statusChanges.map((change) => (
            <li key={change.id} className="space-y-0.5">
              <p className="text-body">
                <span className="font-medium">{statuses(change.toStatus)}</span>
                <span className="text-muted-foreground"> · {actors(change.actorKind)}</span>
              </p>
              <p className="text-body-sm text-muted-foreground">
                {format.dateTime(new Date(change.createdAt), 'long')}
              </p>
              {change.reason !== null && (
                <p className="text-body-sm" dir="auto">
                  {t('reason', { reason: change.reason })}
                </p>
              )}
            </li>
          ))}
        </ol>
      </section>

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
