import { Download } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { DownloadLink } from '@/components/catalog/download-link';
import { ExportFailed } from '@/components/catalog/export-failed';
import { OfferImportForm } from '@/components/seller/offer-import-form';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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

const HOW = ['template', 'fill', 'validate', 'apply'] as const;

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
  const files = [
    { key: 'template', href: myOffersExportHref(seller.id, { template: true }) },
    { key: 'export', href: myOffersExportHref(seller.id) },
  ] as const;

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
      <Card>
        <CardHeader>
          <CardTitle>{t('how.title')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <ol className="list-decimal space-y-2 ps-5 text-body-sm">
            {HOW.map((step) => (
              <li key={step}>{t(`how.${step}`)}</li>
            ))}
          </ol>
          <ul className="flex flex-wrap gap-2">
            {files.map((file) => (
              <li key={file.key}>
                <DownloadLink
                  href={file.href}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-label hover:bg-accent"
                >
                  <Download aria-hidden="true" className="size-4" />
                  {t(`files.${file.key}`)}
                </DownloadLink>
              </li>
            ))}
          </ul>
          <p className="text-caption text-muted-foreground">{t('columns')}</p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t('form.title')}</CardTitle>
          <CardDescription>{t('form.intro')}</CardDescription>
        </CardHeader>
        <CardContent>
          <OfferImportForm
            request={requestOfferImportUpload.bind(null, locale)}
            run={importMyOffers.bind(null, locale, seller.id)}
          />
        </CardContent>
      </Card>
    </>
  );
}
