import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import {
  PeriodPicker,
  SalesPerDay,
  SalesTiles,
  TopProductsTable,
} from '@/components/reports/report-sections';
import { SellerStatusBadge } from '@/components/sellers/status-badges';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { cairoDay } from '@/lib/cairo';
import { deskReportsPath, reportPeriodFrom } from '@/lib/reports/forms';
import { loadDeskReport } from '@/lib/reports/server';
import { sellerPath } from '@/lib/sellers/forms';
import { loadSeller } from '@/lib/sellers/server';

interface PageProps {
  params: Promise<{ locale: string; sellerId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const { sellerId } = await params;
  const [seller, t] = await Promise.all([
    loadSeller(locale, sellerId),
    getTranslations({ locale, namespace: 'reports' }),
  ]);
  return { title: `${t('title')} · ${seller.name}` };
}

/** A store's sales report as staff read it: the same figures the store's team sees. */
export default async function DeskReportsPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const { sellerId } = await params;
  const today = cairoDay(new Date());
  const period = reportPeriodFrom(await searchParams, today);
  const [seller, { sales, products }, t] = await Promise.all([
    loadSeller(locale, sellerId),
    loadDeskReport(locale, sellerId, period),
    getTranslations('reports'),
  ]);

  return (
    <>
      <div>
        <Link href={sellerPath(seller.id)} className="text-label text-primary hover:underline">
          <bdi>{seller.name}</bdi>
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-h2">{t('title')}</h2>
          <SellerStatusBadge status={seller.status} />
        </div>
        <p className="mt-1 max-w-prose text-body-sm text-muted-foreground">{t('staffIntro')}</p>
      </div>
      <PeriodPicker path={deskReportsPath(seller.id)} period={period} today={today} />
      <SalesTiles report={sales} locale={locale} />
      <SalesPerDay report={sales} locale={locale} />
      <TopProductsTable products={products.products} locale={locale} />
    </>
  );
}
