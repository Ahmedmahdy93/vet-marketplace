import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import {
  PeriodPicker,
  SalesPerDay,
  SalesTiles,
  TopProductsTable,
} from '@/components/reports/report-sections';
import { resolveLocale } from '@/i18n/server';
import { cairoDay } from '@/lib/cairo';
import { myReportsPath, reportPeriodFrom } from '@/lib/reports/forms';
import { loadMyReport } from '@/lib/reports/server';
import { loadMySeller } from '@/lib/seller/server';

interface PageProps {
  params: Promise<{ locale: string; sellerId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'reports' });
  return { title: t('title') };
}

/**
 * The store's sales over a period (the last 30 days unless another is chosen): what was ordered
 * and closed, the commission, sales per day and the best sellers with their page views.
 */
export default async function MyReportsPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const { sellerId } = await params;
  const today = cairoDay(new Date());
  const period = reportPeriodFrom(await searchParams, today);
  const seller = await loadMySeller(locale, sellerId);
  const [{ sales, products }, t] = await Promise.all([
    loadMyReport(locale, seller.id, period),
    getTranslations('reports'),
  ]);

  return (
    <>
      <div>
        <h2 className="text-h2">{t('title')}</h2>
        <p className="mt-1 max-w-prose text-body-sm text-muted-foreground">{t('intro')}</p>
      </div>
      <PeriodPicker path={myReportsPath(seller.id)} period={period} today={today} />
      <SalesTiles report={sales} locale={locale} />
      <SalesPerDay report={sales} locale={locale} />
      <TopProductsTable products={products.products} locale={locale} />
    </>
  );
}
