import { useFormatter, useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import {
  monthDate,
  type Statement,
  type StatementDetail,
  type StatementLine,
} from '@/lib/commission/forms';
import { percent, price } from '@/lib/money';

/** A calendar day the API wrote (yyyy-mm-dd) as an instant the `date` format reads. */
const dayDate = (day: string): Date => new Date(`${day}T00:00:00Z`);

/** Open: the store owes the total; settled: nothing is due. */
export function StatementStatusBadge({ status }: { status: Statement['status'] }) {
  const t = useTranslations('statements.statuses');
  return <Badge variant={status === 'open' ? 'warning' : 'success'}>{t(status)}</Badge>;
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
              <StatementStatusBadge status={statement.status} />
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
            <p className="text-title">
              <bdi>{price(statement.totalDue, locale)}</bdi>
            </p>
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
        <StatementStatusBadge status={statement.status} />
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
          <div className="flex items-baseline justify-between gap-4">
            <dt className="text-body-sm text-muted-foreground">{t('dueDate')}</dt>
            <dd className="text-body">{format.dateTime(dayDate(statement.dueDate), 'date')}</dd>
          </div>
        </dl>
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
