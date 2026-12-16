import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { ExportFailed } from '@/components/catalog/export-failed';
import { ExportLink } from '@/components/catalog/export-link';
import { OfferFilterForm } from '@/components/sellers/offer-filter-form';
import { OfferStatusBadge } from '@/components/sellers/status-badges';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { price } from '@/lib/money';
import {
  canListOffers,
  myOfferPath,
  myOffersExportHref,
  myOffersHref,
  myOffersPath,
  myRequestsPath,
  newOfferHref,
} from '@/lib/seller/forms';
import { loadMyOffers, loadMySeller, loadPublicProductsByIds } from '@/lib/seller/server';
import { offerFilterFrom } from '@/lib/sellers/forms';

interface PageProps {
  params: Promise<{ locale: string; sellerId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'seller.offers' });
  return { title: t('title') };
}

/** What the store lists, newest first, with the file links and the way to a new offer. */
export default async function MyOffersPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const { sellerId } = await params;
  const query = await searchParams;
  const filter = offerFilterFrom(query);
  const path = myOffersPath(sellerId);
  const [seller, { offers, nextCursor }, t, tOffers, format] = await Promise.all([
    loadMySeller(locale, sellerId),
    loadMyOffers(locale, sellerId, filter),
    getTranslations('seller.offers'),
    getTranslations('admin.offers'),
    getFormatter(),
  ]);
  const products = await loadPublicProductsByIds(
    locale,
    offers.map((offer) => offer.productId),
  );
  const nameOf = (productId: string): string =>
    products.get(productId)?.name ?? tOffers('unknownProduct');

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-h2">{t('title')}</h2>
          <p className="mt-1 max-w-prose text-body-sm text-muted-foreground">{t('intro')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <ExportLink href={myOffersExportHref(seller.id, { status: filter.status })} />
          <Link
            href={myOffersPath(seller.id, '/import')}
            className={buttonVariants({ variant: 'outline' })}
          >
            {t('importLink')}
          </Link>
          {canListOffers(seller) && (
            <Link href={newOfferHref(seller.id)} className={buttonVariants()}>
              {t('new')}
            </Link>
          )}
        </div>
      </div>
      {!canListOffers(seller) && (
        <p className="rounded-lg border bg-muted/40 p-4 text-body-sm">{t('notActive')}</p>
      )}
      <ExportFailed status={query.export} />
      <OfferFilterForm path={path} filter={filter} productFilter={false} />
      {offers.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-body-sm text-muted-foreground">
          {filter.status === undefined ? t('empty') : tOffers('empty')}
        </p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {offers.map((offer) => (
            <li
              key={offer.id}
              className="flex flex-wrap items-center justify-between gap-3 p-4 text-card-foreground"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={myOfferPath(seller.id, offer.id)}
                    className="text-title hover:underline"
                  >
                    {nameOf(offer.productId)}
                  </Link>
                  <OfferStatusBadge status={offer.status} />
                </div>
                <p className="text-body-sm text-muted-foreground">
                  <bdi>{price(offer.unitPrice, locale)}</bdi> ·{' '}
                  {tOffers('available', { n: format.number(offer.stock.available, 'integer') })} ·{' '}
                  {tOffers('tiersCount', {
                    count: offer.priceTiers.length,
                    n: format.number(offer.priceTiers.length, 'integer'),
                  })}
                </p>
              </div>
              <Link
                href={myOfferPath(seller.id, offer.id)}
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
              >
                {tOffers('open')}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {nextCursor !== null && (
        <p>
          <Link
            href={myOffersHref(seller.id, filter, nextCursor)}
            className={buttonVariants({ variant: 'outline' })}
          >
            {tOffers('more')}
          </Link>
        </p>
      )}
      <p className="text-body-sm text-muted-foreground">
        {t('missing')}{' '}
        <Link href={myRequestsPath(seller.id, '/new')} className="text-primary hover:underline">
          {t('missingLink')}
        </Link>
      </p>
    </>
  );
}
