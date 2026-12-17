import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ExportFailed } from '@/components/catalog/export-failed';
import { OfferFileSection } from '@/components/seller/offer-file-section';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { importMyOffers, requestOfferImportUpload } from '@/lib/seller/actions';
import { myOffersExportHref, myOffersPath } from '@/lib/seller/forms';
import { loadMySeller } from '@/lib/seller/server';

interface PageProps {
  params: Promise<{ locale: string; sellerId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'seller.offers.imports' });
  return { title: t('title') };
}

/** The store's offers as a spreadsheet: the template or the current file to edit, then a check run and the real one. */
export default async function MyOffersImportPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const { sellerId } = await params;
  const query = await searchParams;
  const [seller, t, tOffers] = await Promise.all([
    loadMySeller(locale, sellerId),
    getTranslations('seller.offers.imports'),
    getTranslations('seller.offers'),
  ]);

  return (
    <>
      <div>
        <Link href={myOffersPath(seller.id)} className="text-label text-primary hover:underline">
          {tOffers('title')}
        </Link>
        <h2 className="text-h2">{t('title')}</h2>
        <p className="mt-1 max-w-prose text-body-sm text-muted-foreground">{t('intro')}</p>
      </div>
      <ExportFailed status={query.export} />
      <OfferFileSection
        templateHref={myOffersExportHref(seller.id, { template: true })}
        exportHref={myOffersExportHref(seller.id)}
        request={requestOfferImportUpload.bind(null, locale)}
        run={importMyOffers.bind(null, locale, seller.id)}
      />
    </>
  );
}
