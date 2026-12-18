import { useFormatter, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import {
  type Adjustment,
  isPartlyPaid,
  monthDate,
  type SettlementPayment,
  type Statement,
  type StatementDetail,
  type StatementLine,
} from '@/lib/commission/forms';
import { percent, price } from '@/lib/money';

/** A calendar day the API wrote (yyyy-mm-dd) as an instant the `date` format reads. */
const dayDate = (day: string): Date => new Date(`${day}T00:00:00Z`);

/** Open: the store owes the balance; settled: nothing is due. Overdue: unpaid past its grace. */
export function StatementStatusBadge({
  status,
  overdue = false,
}: {
  status: Statement['status'];
  overdue?: boolean;
}) {
  const t = useTranslations('statements.statuses');
  return (
    <>
      <Badge variant={status === 'open' ? 'warning' : 'success'}>{t(status)}</Badge>
      {overdue && status === 'open' && <Badge variant="destructive">{t('overdue')}</Badge>}
    </>
  );
}

interface StatementListProps {
  statements: readonly Statement[];
  locale: Locale;
  /** Where each statement opens. */
  statementHref: (statement: Statement) => string;
  /** Staff read every store's statements, so each row names its store. */
  showSeller?: boolean;
}

/** The rows of a statements list: month, store, lines, due date and the total due. */
export function StatementList({
  statements,
  locale,
  statementHref,
  showSeller = false,
}: StatementListProps) {
  const t = useTranslations('statements');
  const format = useFormatter();
  return (
    <ul className="divide-y rounded-xl border bg-card">
      {statements.map((statement) => (
        <li
          key={statement.id}
          className="flex flex-wrap items-center justify-between gap-3 p-4 text-card-foreground"
        >
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Link href={statementHref(statement)} className="text-title hover:underline">
                {t('title', { month: format.dateTime(monthDate(statement.month), 'month') })}
              </Link>
              <StatementStatusBadge status={statement.status} overdue={statement.overdue} />
            </div>
            <p className="text-body-sm text-muted-foreground">
              {showSeller && (
                <>
                  <span dir="auto">{statement.sellerName}</span>
                  {' · '}
                </>
              )}
              {t('lineCount', {
                count: statement.lineCount,
                n: format.number(statement.lineCount, 'integer'),
              })}
              {' · '}
              {t('dueOn', { date: format.dateTime(dayDate(statement.dueDate), 'date') })}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-end">
              <p className="text-title">
                <bdi>{price(statement.totalDue, locale)}</bdi>
              </p>
              {statement.status === 'open' && isPartlyPaid(statement) && (
                <p className="text-caption text-muted-foreground">
                  {t('balanceLeft', { amount: price(statement.balance, locale) })}
                </p>
              )}
            </div>
            <Link
              href={statementHref(statement)}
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

/** A statement's heading: its month, store and status, and when it was issued. */
export function StatementHeading({
  statement,
  backHref,
  backLabel,
}: {
  statement: Statement;
  backHref: string;
  backLabel: string;
}) {
  const t = useTranslations('statements');
  const format = useFormatter();
  return (
    <div>
      <Link href={backHref} className="text-label text-primary hover:underline">
        {backLabel}
      </Link>
      <div className="mt-1 flex flex-wrap items-center gap-3">
        <h2 className="text-h2">
          {t('title', { month: format.dateTime(monthDate(statement.month), 'month') })}
        </h2>
        <StatementStatusBadge status={statement.status} overdue={statement.overdue} />
      </div>
      <p className="mt-1 text-body-sm text-muted-foreground">
        <span dir="auto">{statement.sellerName}</span>
        {' · '}
        {t('issuedOn', { date: format.dateTime(new Date(statement.issuedAt), 'long') })}
      </p>
    </div>
  );
}

/** What the store pays: the commission on its sales, adjustments, VAT on the commission, by when. */
export function StatementTotals({ statement, locale }: { statement: Statement; locale: Locale }) {
  const t = useTranslations('statements.totals');
  const format = useFormatter();
  const row = (label: string, amount: string, strong = false) => (
    <div className="flex items-baseline justify-between gap-4">
      <dt className={strong ? 'text-title' : 'text-body-sm text-muted-foreground'}>{label}</dt>
      <dd className={strong ? 'text-title' : 'text-body'}>
        <bdi>{price(amount, locale)}</bdi>
      </dd>
    </div>
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
        <CardDescription>
          {statement.status === 'settled' ? t('settledIntro') : t('openIntro')}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="space-y-2">
          {row(t('sales'), statement.salesTotal)}
          {row(t('commission'), statement.commissionTotal)}
          {row(t('adjustments'), statement.adjustmentsTotal)}
          {row(
            statement.vatPercent === null
              ? t('vatNoRate')
              : t('vat', { percent: percent(statement.vatPercent, locale) }),
            statement.vatAmount,
          )}
          <div className="border-t pt-2">{row(t('totalDue'), statement.totalDue, true)}</div>
          {isPartlyPaid(statement) && (
            <>
              {row(t('paid'), statement.paidTotal)}
              {row(t('balance'), statement.balance, true)}
            </>
          )}
          <div className="flex items-baseline justify-between gap-4">
            <dt className="text-body-sm text-muted-foreground">{t('dueDate')}</dt>
            <dd className="text-body">{format.dateTime(dayDate(statement.dueDate), 'date')}</dd>
          </div>
        </dl>
        {statement.overdue && statement.overdueAt !== null && statement.status === 'open' && (
          <p className="mt-3 text-body-sm text-destructive">
            {t('overdueSince', {
              date: format.dateTime(new Date(statement.overdueAt), 'long'),
            })}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

interface StatementLinesProps {
  statement: StatementDetail;
  locale: Locale;
  /** The product's name in the page's language, or a word for one no longer listed. */
  productName: (productId: string) => string;
  /** The order page each line links to. */
  orderHref: (line: StatementLine) => string;
}

/** Each order line the statement bills, with the commission frozen when the order was placed. */
export function StatementLines({ statement, locale, productName, orderHref }: StatementLinesProps) {
  const t = useTranslations('statements.lines');
  const parts = useTranslations('orderParts');
  const format = useFormatter();
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
        <CardDescription>{t('intro')}</CardDescription>
      </CardHeader>
      <CardContent>
        {statement.lines.length === 0 ? (
          <p className="text-body-sm text-muted-foreground">{t('none')}</p>
        ) : (
          <ul className="divide-y">
            {statement.lines.map((line) => (
              <li
                key={line.orderLineId}
                className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
              >
                <div className="min-w-0 space-y-1">
                  <p className="text-body font-medium" dir="auto">
                    {productName(line.productId)}
                  </p>
                  <p className="text-body-sm text-muted-foreground">
                    <Link href={orderHref(line)} className="text-primary hover:underline">
                      {parts('title', { number: line.orderNumber })}
                    </Link>
                    {' · '}
                    {parts('quantityAt', {
                      count: line.quantity,
                      n: format.number(line.quantity, 'integer'),
                      price: price(line.unitPrice, locale),
                    })}
                    {' · '}
                    {t('closedOn', { date: format.dateTime(new Date(line.closedAt), 'short') })}
                  </p>
                  <p className="text-body-sm text-muted-foreground">
                    {parts('commission', {
                      percent: percent(line.commissionPercent, locale),
                      amount: price(line.commissionAmount, locale),
                    })}
                    {' · '}
                    {t(`sources.${line.commissionSource.kind}`)}
                  </p>
                </div>
                <p className="text-body">
                  <bdi>{price(line.lineTotal, locale)}</bdi>
                </p>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

interface StatementAdjustmentsProps {
  adjustments: readonly Adjustment[];
  locale: Locale;
  /** The claim page a claim credit links to, for the reader. */
  claimHref: (claimId: string) => string;
}

/**
 * What the statement adds to or takes off the commission: the commission given back on claim
 * refunds, corrections staff recorded, and credit carried over from an earlier statement.
 */
export function StatementAdjustments({
  adjustments,
  locale,
  claimHref,
}: StatementAdjustmentsProps) {
  const t = useTranslations('statements.adjustments');
  if (adjustments.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
        <CardDescription>{t('intro')}</CardDescription>
      </CardHeader>
      <CardContent>
        <AdjustmentRows adjustments={adjustments} locale={locale} claimHref={claimHref} />
      </CardContent>
    </Card>
  );
}

interface AdjustmentRowsProps {
  adjustments: readonly Adjustment[];
  locale: Locale;
  claimHref: (claimId: string) => string;
  /** Where each adjustment's statement opens, in lists that show adjustments of several. */
  statementHref?: ((statementId: string) => string) | undefined;
  /** The store's name, in staff's list of every store's adjustments. */
  storeName?: ((sellerId: string) => string) | undefined;
}

/** Adjustments as rows: the kind and what it is for, when it was recorded, and the amount. */
export function AdjustmentRows({
  adjustments,
  locale,
  claimHref,
  statementHref,
  storeName,
}: AdjustmentRowsProps) {
  const t = useTranslations('statements.adjustments');
  const parts = useTranslations('orderParts');
  const format = useFormatter();
  return (
    <ul className="divide-y">
      {adjustments.map((adjustment) => (
        <li
          key={adjustment.id}
          className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
        >
          <div className="min-w-0 space-y-1">
            <p className="text-body font-medium">
              {t(`kinds.${adjustment.kind}`)}
              {storeName !== undefined && (
                <span className="font-normal text-muted-foreground">
                  {' · '}
                  <bdi>{storeName(adjustment.sellerId)}</bdi>
                </span>
              )}
            </p>
            {adjustment.claim !== null && (
              <p className="text-body-sm text-muted-foreground">
                <Link
                  href={claimHref(adjustment.claim.claimId)}
                  className="text-primary hover:underline"
                >
                  {t('claim', { number: adjustment.claim.claimNumber })}
                </Link>
                {' · '}
                {parts('title', { number: adjustment.claim.orderNumber })}
                {' · '}
                {t('claimCredit', {
                  refund: price(adjustment.claim.refundAmount, locale),
                  percent: percent(adjustment.claim.commissionPercent, locale),
                })}
              </p>
            )}
            {adjustment.reason !== null && (
              <p className="text-body-sm">
                {t('reason')} <bdi className="whitespace-pre-line">{adjustment.reason}</bdi>
              </p>
            )}
            <p className="text-caption text-muted-foreground">
              {t('recordedOn', { date: format.dateTime(new Date(adjustment.recordedAt), 'long') })}
              {' · '}
              {adjustment.statementId === null ? (
                t('waiting')
              ) : statementHref === undefined ? (
                t('onStatement')
              ) : (
                <Link
                  href={statementHref(adjustment.statementId)}
                  className="text-primary hover:underline"
                >
                  {t('onStatement')}
                </Link>
              )}
            </p>
          </div>
          <p className="text-body">
            <bdi>{price(adjustment.amount, locale)}</bdi>
          </p>
        </li>
      ))}
    </ul>
  );
}

interface StatementPaymentsProps {
  payments: readonly SettlementPayment[];
  locale: Locale;
  /** Staff's names by id; the store's team reads no names. */
  names?: ReadonlyMap<string, string | null> | undefined;
  /** A step under a payment, such as staff's form to reverse it. */
  actionFor?: ((payment: SettlementPayment) => ReactNode) | undefined;
  /** A form under the list, such as staff's form to record a payment. */
  children?: ReactNode;
}

/** The money the store paid towards the statement, and any payment taken back, oldest first. */
export function StatementPayments({
  payments,
  locale,
  names,
  actionFor,
  children,
}: StatementPaymentsProps) {
  const t = useTranslations('statements.payments');
  const format = useFormatter();
  const byId = new Map(payments.map((payment) => [payment.id, payment]));
  if (payments.length === 0 && children === undefined) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
        <CardDescription>{t('intro')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {payments.length === 0 ? (
          <p className="text-body-sm text-muted-foreground">{t('none')}</p>
        ) : (
          <ul className="divide-y">
            {payments.map((payment) => {
              const reversed =
                payment.reversesPaymentId === null
                  ? undefined
                  : byId.get(payment.reversesPaymentId);
              // Only staff read who recorded it.
              const recordedBy =
                payment.recordedBy === undefined ? undefined : names?.get(payment.recordedBy);
              return (
                <li key={payment.id} className="space-y-1 py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <p className="text-body font-medium">
                        {payment.kind === 'reversal'
                          ? t('reversal')
                          : payment.method === null
                            ? t('payment')
                            : t(`methods.${payment.method}`)}
                        {payment.reversedBy !== null && (
                          <span className="font-normal text-muted-foreground">
                            {' · '}
                            {t('reversed')}
                          </span>
                        )}
                      </p>
                      <p className="text-body-sm text-muted-foreground">
                        {payment.receivedOn !== null &&
                          t('receivedOn', {
                            date: format.dateTime(dayDate(payment.receivedOn), 'date'),
                          })}
                        {payment.kind === 'reversal' &&
                          reversed !== undefined &&
                          t('reverses', { amount: price(reversed.amount, locale) })}
                        {payment.reference !== null && (
                          <>
                            {' · '}
                            {t('reference')} <bdi>{payment.reference}</bdi>
                          </>
                        )}
                      </p>
                      {payment.reason !== null && (
                        <p className="text-body-sm">
                          {t('reason')} <bdi className="whitespace-pre-line">{payment.reason}</bdi>
                        </p>
                      )}
                      <p className="text-caption text-muted-foreground">
                        {recordedBy === undefined
                          ? t('recordedOn', {
                              date: format.dateTime(new Date(payment.createdAt), 'long'),
                            })
                          : t('recordedBy', {
                              name: recordedBy ?? t('unknownStaff'),
                              date: format.dateTime(new Date(payment.createdAt), 'long'),
                            })}
                      </p>
                    </div>
                    <p className="text-body">
                      <bdi>{price(payment.amount, locale)}</bdi>
                    </p>
                  </div>
                  {actionFor?.(payment)}
                </li>
              );
            })}
          </ul>
        )}
        {children}
      </CardContent>
    </Card>
  );
}
