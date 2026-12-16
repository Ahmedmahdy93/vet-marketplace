import { Banknote, FileText, Smartphone } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { DetailItem } from '@/components/detail-item';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { isZeroAmount, percent, price } from '@/lib/money';
import type { Order, Payment, PaymentProof } from '@/lib/orders/server';
import { OrderStatusBadge, PaymentStatusBadge, ProofStatusBadge } from './status-badges';

/**
 * The parts of an order page that the buyer, the store's team and staff share. They differ only
 * in who reads them: the store and staff see the commission, and the history names each side
 * from the reader's point of view.
 */
export type OrderAudience = 'buyer' | 'seller' | 'staff';

interface OrderLinesProps {
  order: Order;
  locale: Locale;
  /** For the store and staff: the commission of each line and in total, as frozen at checkout. */
  showCommission?: boolean;
  /** What the reader may do about one line, such as reporting a problem with its packs. */
  lineExtra?: ((line: Order['lines'][number]) => ReactNode) | undefined;
}

/** What was bought, at the prices frozen when the order was placed, and the totals. */
export function OrderLines({ order, locale, showCommission = false, lineExtra }: OrderLinesProps) {
  const t = useTranslations('orderParts');
  const format = useFormatter();
  const { totals } = order;
  return (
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
              {showCommission &&
                line.commissionPercent !== undefined &&
                line.commissionAmount !== undefined && (
                  <p className="text-body-sm text-muted-foreground">
                    <bdi>
                      {t('commission', {
                        percent: percent(line.commissionPercent, locale),
                        amount: price(line.commissionAmount, locale),
                      })}
                    </bdi>
                  </p>
                )}
              {lineExtra?.(line)}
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
            <bdi>{price(totals.linesTotal, locale)}</bdi>
          </dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">{t('deliveryFee')}</dt>
          <dd>
            <bdi>{price(totals.deliveryFee, locale)}</bdi>
          </dd>
        </div>
        {!isZeroAmount(totals.roundingAmount) && (
          <div className="flex justify-between gap-4">
            <dt className="text-muted-foreground">{t('rounding')}</dt>
            <dd>
              <bdi>{price(totals.roundingAmount, locale)}</bdi>
            </dd>
          </div>
        )}
        <div className="flex justify-between gap-4 text-title">
          <dt>{t('totalDue')}</dt>
          <dd>
            <bdi>{price(totals.totalDue, locale)}</bdi>
          </dd>
        </div>
        {showCommission && totals.commissionTotal !== undefined && (
          <div className="flex justify-between gap-4 text-muted-foreground">
            <dt>{t('commissionTotal')}</dt>
            <dd>
              <bdi>{price(totals.commissionTotal, locale)}</bdi>
            </dd>
          </div>
        )}
      </dl>
    </section>
  );
}

interface OrderDeliveryProps {
  order: Order;
  /** The governorate's name in the page's language. */
  regionName: string | undefined;
  /** Who the order is for, on the store's and staff's pages. */
  buyerName?: string | undefined;
}

/** Where the order goes, who takes it, and the shipment once it left. */
export function OrderDelivery({ order, regionName, buyerName }: OrderDeliveryProps) {
  const t = useTranslations('orderParts');
  const format = useFormatter();
  const { shipTo, shipment } = order;
  return (
    <section aria-labelledby="order-delivery" className="space-y-3 rounded-xl border bg-card p-4">
      <h3 id="order-delivery" className="text-h3">
        {t('delivery')}
      </h3>
      <dl className="space-y-3">
        {buyerName !== undefined && (
          <DetailItem label={t('buyer')}>
            <span dir="auto">{buyerName}</span>
            {order.buyerTaxNumber !== null && (
              <>
                {' · '}
                {t('taxNumber')} <span dir="ltr">{order.buyerTaxNumber}</span>
              </>
            )}
          </DetailItem>
        )}
        <DetailItem label={t('shipTo')}>
          <span dir="auto">
            {[shipTo.addressLine, shipTo.city, regionName]
              .filter((part) => part !== undefined && part !== '')
              .join('، ')}
          </span>
        </DetailItem>
        <DetailItem label={t('contact')}>
          <span dir="auto">{shipTo.contactName}</span> · <span dir="ltr">{shipTo.phone}</span>
        </DetailItem>
        {shipment !== null && (
          <DetailItem label={t('shipment')}>
            {t('shippedOn', { date: format.dateTime(new Date(shipment.shippedAt), 'long') })}
            {shipment.courierName !== null && (
              <>
                {' · '}
                <span dir="auto">{shipment.courierName}</span>
              </>
            )}
            {shipment.trackingNumber !== null && (
              <>
                {' · '}
                {t('tracking')}{' '}
                <span dir="ltr" className="text-code">
                  {shipment.trackingNumber}
                </span>
              </>
            )}
          </DetailItem>
        )}
      </dl>
    </section>
  );
}

/** Every step of the order, oldest first, with who took it and why. */
export function OrderHistory({ order, audience }: { order: Order; audience: OrderAudience }) {
  const t = useTranslations('orderParts');
  const statuses = useTranslations('buyer.orderStatuses');
  const format = useFormatter();
  return (
    <section aria-labelledby="order-history" className="space-y-3 rounded-xl border bg-card p-4">
      <h3 id="order-history" className="text-h3">
        {t('history')}
      </h3>
      <ol className="space-y-3 border-s ps-4">
        {order.statusChanges.map((change) => (
          <li key={change.id} className="space-y-0.5">
            <p className="text-body">
              <span className="font-medium">{statuses(change.toStatus)}</span>
              <span className="text-muted-foreground">
                {' · '}
                {t(`actors.${audience}.${change.actorKind}`)}
              </span>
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
  );
}

interface PaymentOverviewProps {
  payment: Payment;
  /** Where a proof's receipt opens (a link that answers with a short-lived download), if anywhere. */
  proofHref?: ((proof: PaymentProof) => string) | undefined;
  /** What the reader may do about one proof, such as rejecting it. */
  proofActions?: ((proof: PaymentProof) => ReactNode) | undefined;
  /** What the reader reads and does about the payment as a whole, under its status. */
  children?: ReactNode;
}

/** The order's payment: its status and method, the reader's own part, and the proofs sent. */
export function PaymentOverview({
  payment,
  proofHref,
  proofActions,
  children,
}: PaymentOverviewProps) {
  const t = useTranslations('orderParts.payment');
  const methods = useTranslations('buyer.paymentMethods');
  const format = useFormatter();
  return (
    <section aria-labelledby="order-payment" className="space-y-4 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center gap-3">
        <h3 id="order-payment" className="text-h3">
          {t('title')}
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
      {children}
      {payment.proofs.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-title">{t('proofs')}</h4>
          <ul className="divide-y rounded-lg border">
            {payment.proofs.map((proof) => (
              <li key={proof.id} className="space-y-2 p-3 text-body-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <ProofStatusBadge status={proof.status} />
                  <span className="text-muted-foreground">
                    {format.dateTime(new Date(proof.createdAt), 'long')}
                  </span>
                </div>
                {proof.reference !== null && (
                  <p>
                    {t('referenceIs')}{' '}
                    <span dir="ltr" className="text-code">
                      {proof.reference}
                    </span>
                  </p>
                )}
                {proof.file !== null &&
                  (proofHref === undefined ? (
                    <p>{t('fileAttached')}</p>
                  ) : (
                    <p>
                      {/* A route handler that answers with a short-lived link: opened in a new tab. */}
                      <Link
                        href={proofHref(proof)}
                        prefetch={false}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 text-primary underline-offset-4 hover:underline"
                      >
                        <FileText aria-hidden="true" className="size-4" />
                        {t('openFile')}
                      </Link>
                    </p>
                  ))}
                {proof.rejectionReason !== null && (
                  <p className="text-destructive" dir="auto">
                    {t('rejected', { reason: proof.rejectionReason })}
                  </p>
                )}
                {proofActions?.(proof)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/** The back link and heading of an order page, with the way to its invoice once it has one. */
export function OrderHeading({
  order,
  backHref,
  backLabel,
  extra,
  invoiceHref,
}: {
  order: Order;
  backHref: string;
  backLabel: string;
  /** Flags beside the status, such as a late order. */
  extra?: ReactNode;
  /** The order's invoice page, for an order that has one (`hasInvoice`). */
  invoiceHref?: string | undefined;
}) {
  const t = useTranslations('orderParts');
  const invoice = useTranslations('invoice');
  const format = useFormatter();
  return (
    <div className="space-y-1">
      <p className="text-body-sm">
        <Link href={backHref} className="text-primary underline-offset-4 hover:underline">
          {backLabel}
        </Link>
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-h2">{t('title', { number: order.number })}</h2>
        <OrderStatusBadge status={order.status} />
        {extra}
        {invoiceHref !== undefined && (
          <Link
            href={invoiceHref}
            className={buttonVariants({ variant: 'outline', size: 'sm', className: 'ms-auto' })}
          >
            <FileText aria-hidden="true" />
            {invoice('open')}
          </Link>
        )}
      </div>
      <p className="text-body-sm text-muted-foreground">
        {order.sellerName} ·{' '}
        {t('placedOn', { date: format.dateTime(new Date(order.placedAt), 'long') })}
      </p>
    </div>
  );
}

/**
 * The payment as the store and staff follow it: the amount, where an InstaPay transfer goes, when
 * it was confirmed and how, the refund, and a line on what the status asks of them.
 */
export function PaymentFacts({ payment, locale }: { payment: Payment; locale: Locale }) {
  const t = useTranslations('orderDesk.payment');
  const format = useFormatter();
  const note =
    payment.status === 'pending'
      ? payment.method === 'instapay'
        ? 'pendingInstapay'
        : payment.sellerIsPlatform
          ? 'pendingCashOwnStock'
          : 'pendingCash'
      : payment.status === 'refund_due'
        ? 'refundDue'
        : payment.status === 'failed'
          ? 'failed'
          : undefined;
  return (
    <div className="space-y-3">
      <dl className="grid gap-3 sm:grid-cols-2">
        <DetailItem label={t('amount')}>
          <bdi>{price(payment.amount, locale)}</bdi>
        </DetailItem>
        {payment.instapayAddress !== null && (
          <DetailItem label={t('instapayAddress')} ltr>
            {payment.instapayAddress}
          </DetailItem>
        )}
        {payment.confirmedAt !== null && (
          <DetailItem label={t('confirmedAt')}>
            {format.dateTime(new Date(payment.confirmedAt), 'long')}
            {payment.confirmedByKind === 'delivery' && <> · {t('byDelivery')}</>}
          </DetailItem>
        )}
        {payment.refundedAt !== null && (
          <DetailItem label={t('refundedAt')}>
            {format.dateTime(new Date(payment.refundedAt), 'long')}
            {payment.refundReference !== null && (
              <>
                {' · '}
                <span dir="ltr" className="text-code">
                  {payment.refundReference}
                </span>
              </>
            )}
          </DetailItem>
        )}
      </dl>
      {note !== undefined && (
        <p className="text-body-sm text-muted-foreground">{t(`notes.${note}`)}</p>
      )}
    </div>
  );
}
