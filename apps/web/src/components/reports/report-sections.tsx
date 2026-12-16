import { useFormatter, useTranslations } from 'next-intl';
import { FilterForm } from '@/components/forms/filter-form';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { price } from '@/lib/money';
import {
  isPresetPeriod,
  PRESET_DAYS,
  presetPeriod,
  type ReportPeriod,
  reportHref,
  type SalesReport,
  type TopProduct,
} from '@/lib/reports/forms';
import { cn } from '@/lib/utils';
import { SalesChart } from './sales-chart';

/** A calendar day from the API (yyyy-mm-dd) as an instant the `date` format reads. */
const dayDate = (day: string): Date => new Date(`${day}T00:00:00Z`);

interface PeriodPickerProps {
  /** The report's own path, without the locale. */
  path: string;
  period: ReportPeriod;
  /** Today in Cairo. */
  today: string;
}

/**
 * The period the whole report covers, above everything it scopes: the usual ranges first, then
 * any two days (at most a year and a day apart).
 */
export function PeriodPicker({ path, period, today }: PeriodPickerProps) {
  const t = useTranslations('reports.period');
  return (
    <div className="space-y-3">
      <nav aria-label={t('presets')}>
        <ul className="flex flex-wrap gap-2">
          {PRESET_DAYS.map((days) => {
            const current = isPresetPeriod(period, days, today);
            return (
              <li key={days}>
                <Link
                  href={reportHref(path, presetPeriod(days, today))}
                  aria-current={current ? 'page' : undefined}
                  className={cn(
                    'inline-flex h-9 items-center rounded-full border px-4 text-label transition-colors',
                    current
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-input text-muted-foreground hover:text-foreground',
                  )}
                >
                  {t(`last.${String(days) as '7' | '30' | '90' | '365'}`)}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <FilterForm
        path={path}
        fields={[
          {
            kind: 'input',
            name: 'from',
            label: t('from'),
            value: period.from,
            type: 'date',
            ltr: true,
          },
          { kind: 'input', name: 'to', label: t('to'), value: period.to, type: 'date', ltr: true },
        ]}
      />
    </div>
  );
}

/** The report's totals as tiles: what was ordered, what closed, and what the platform kept. */
export function SalesTiles({ report, locale }: { report: SalesReport; locale: Locale }) {
  const t = useTranslations('reports.totals');
  const format = useFormatter();
  const { totals, period } = report;
  const tiles = [
    { key: 'orders', value: format.number(totals.orders, 'integer') },
    { key: 'gmv', value: price(totals.gmv, locale) },
    {
      key: 'averageOrderValue',
      value: totals.averageOrderValue === null ? '—' : price(totals.averageOrderValue, locale),
    },
    { key: 'closedOrders', value: format.number(totals.closedOrders, 'integer') },
    { key: 'netSales', value: price(totals.netSales, locale) },
    { key: 'commission', value: price(totals.commission, locale) },
  ] as const;
  return (
    <section aria-labelledby="report-totals" className="space-y-2">
      <h3 id="report-totals" className="text-h3">
        {t('title', {
          from: format.dateTime(dayDate(period.from), 'date'),
          to: format.dateTime(dayDate(period.to), 'date'),
        })}
      </h3>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {tiles.map((tile) => (
          <div key={tile.key} className="rounded-xl border bg-card p-4 text-card-foreground">
            <dt className="text-body-sm text-muted-foreground">{t(tile.key)}</dt>
            <dd className="mt-1 text-h3 font-semibold">
              <bdi>{tile.value}</bdi>
            </dd>
          </div>
        ))}
      </dl>
      <p className="max-w-prose text-caption text-muted-foreground">{t('note')}</p>
    </section>
  );
}

/** Sales per day as a chart, with every day's figures in a table under it. */
export function SalesPerDay({ report, locale }: { report: SalesReport; locale: Locale }) {
  const t = useTranslations('reports.chart');
  const format = useFormatter();
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
        <CardDescription>{t('intro')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <SalesChart days={report.days} locale={locale} />
        <details>
          <summary className="cursor-pointer text-label text-primary">{t('table')}</summary>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-body-sm">
              <thead>
                <tr className="border-b text-start text-muted-foreground">
                  <th scope="col" className="py-2 pe-3 text-start font-medium">
                    {t('columns.day')}
                  </th>
                  <th scope="col" className="py-2 pe-3 text-end font-medium">
                    {t('columns.orders')}
                  </th>
                  <th scope="col" className="py-2 pe-3 text-end font-medium">
                    {t('columns.gmv')}
                  </th>
                  <th scope="col" className="py-2 pe-3 text-end font-medium">
                    {t('columns.closedOrders')}
                  </th>
                  <th scope="col" className="py-2 pe-3 text-end font-medium">
                    {t('columns.netSales')}
                  </th>
                  <th scope="col" className="py-2 text-end font-medium">
                    {t('columns.commission')}
                  </th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {[...report.days].reverse().map((day) => (
                  <tr key={day.day} className="border-b last:border-b-0">
                    <th scope="row" className="py-2 pe-3 text-start font-normal whitespace-nowrap">
                      {format.dateTime(dayDate(day.day), 'date')}
                    </th>
                    <td className="py-2 pe-3 text-end">{format.number(day.orders, 'integer')}</td>
                    <td className="py-2 pe-3 text-end whitespace-nowrap">
                      <bdi>{price(day.gmv, locale)}</bdi>
                    </td>
                    <td className="py-2 pe-3 text-end">
                      {format.number(day.closedOrders, 'integer')}
                    </td>
                    <td className="py-2 pe-3 text-end whitespace-nowrap">
                      <bdi>{price(day.netSales, locale)}</bdi>
                    </td>
                    <td className="py-2 text-end whitespace-nowrap">
                      <bdi>{price(day.commission, locale)}</bdi>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </CardContent>
    </Card>
  );
}

interface TopProductsProps {
  products: readonly TopProduct[];
  locale: Locale;
}

/** The store's best sellers in the period, by sales, with packs, orders and page views. */
export function TopProductsTable({ products, locale }: TopProductsProps) {
  const t = useTranslations('reports.products');
  const format = useFormatter();
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
        <CardDescription>{t('intro')}</CardDescription>
      </CardHeader>
      <CardContent>
        {products.length === 0 ? (
          <p className="text-body-sm text-muted-foreground">{t('none')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-body-sm">
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th scope="col" className="py-2 pe-3 text-start font-medium">
                    {t('columns.product')}
                  </th>
                  <th scope="col" className="py-2 pe-3 text-end font-medium">
                    {t('columns.gmv')}
                  </th>
                  <th scope="col" className="py-2 pe-3 text-end font-medium">
                    {t('columns.quantity')}
                  </th>
                  <th scope="col" className="py-2 pe-3 text-end font-medium">
                    {t('columns.orders')}
                  </th>
                  <th scope="col" className="py-2 text-end font-medium">
                    {t('columns.views')}
                  </th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {products.map((product) => (
                  <tr key={product.productId} className="border-b last:border-b-0">
                    <th
                      scope="row"
                      className="py-2 pe-3 text-start font-normal"
                      lang={product.language ?? undefined}
                      dir="auto"
                    >
                      {product.name ?? t('unknownProduct')}
                    </th>
                    <td className="py-2 pe-3 text-end whitespace-nowrap">
                      <bdi>{price(product.gmv, locale)}</bdi>
                    </td>
                    <td className="py-2 pe-3 text-end">
                      {format.number(product.quantity, 'integer')}
                    </td>
                    <td className="py-2 pe-3 text-end">
                      {format.number(product.orders, 'integer')}
                    </td>
                    <td className="py-2 text-end">{format.number(product.views, 'integer')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
