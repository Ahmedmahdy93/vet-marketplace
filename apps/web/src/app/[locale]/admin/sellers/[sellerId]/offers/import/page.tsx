import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { ExportFailed } from '@/components/catalog/export-failed';
import { OfferFileSection } from '@/components/seller/offer-file-section';
import { SellerStatusBadge } from '@/components/sellers/status-badges';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { isAdmin } from '@/lib/admin/forms';
import { requireStaff } from '@/lib/admin/server';
import { importSellerOffers, requestSellerOfferImportUpload } from '@/lib/sellers/actions';
import { sellerOffersExportHref, sellerPath } from '@/lib/sellers/forms';
import { loadSeller } from '@/lib/sellers/server';

interface PageProps {
  params: Promise<{ locale: string; sellerId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'admin.offers.imports' });
  return { title: t('title') };
}

/**
 * Administrators only: a seller's offers as a spreadsheet, the platform's own store included. The
 * same file, check run and real run as the store's team has, through the admin routes.
 */
export default async function SellerOffersImportPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const { sellerId } = await params;
  const query = await searchParams;
  const claims = await requireStaff(locale, sellerPath(sellerId, '/offers/import'));
  if (!isAdmin(claims.roles)) notFound();
  const [seller, t, tOffers] = await Promise.all([
    loadSeller(locale, sellerId),
    getTranslations('admin.offers.imports'),
    getTranslations('admin.offers'),
  ]);

  return (
    <>
      <div>
        <Link
          href={sellerPath(seller.id, '/offers')}
          className="text-label text-primary hover:underline"
        >
          {tOffers('ofSeller', { name: seller.name })}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-h2">{t('title')}</h2>
          <SellerStatusBadge status={seller.status} />
        </div>
        <p className="mt-1 max-w-prose text-body-sm text-muted-foreground">{t('intro')}</p>
      </div>
      <ExportFailed status={query.export} />
      <OfferFileSection
        templateHref={sellerOffersExportHref(seller.id, { template: true })}
        exportHref={sellerOffersExportHref(seller.id)}
        request={requestSellerOfferImportUpload.bind(null, locale)}
        run={importSellerOffers.bind(null, locale, seller.id)}
      />
    </>
  );
}
