import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { ExportFailed } from '@/components/catalog/export-failed';
import { ExportLink } from '@/components/catalog/export-link';
import { OfferFilterForm } from '@/components/sellers/offer-filter-form';
import { OfferStatusBadge, SellerStatusBadge } from '@/components/sellers/status-badges';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { isAdmin } from '@/lib/admin/forms';
import { requireStaff } from '@/lib/admin/server';
import { languageOrder, pickText } from '@/lib/catalog/forms';
import { loadLanguages } from '@/lib/catalog/server';
import { price } from '@/lib/money';
import {
  offerFilterFrom,
  sellerOffersExportHref,
  sellerOffersHref,
  sellerPath,
} from '@/lib/sellers/forms';
import { loadProductsByIds, loadSeller, loadSellerOffers } from '@/lib/sellers/server';

interface PageProps {
  params: Promise<{ locale: string; sellerId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const { sellerId } = await params;
  const [seller, t] = await Promise.all([
    loadSeller(locale, sellerId),
    getTranslations({ locale, namespace: 'admin.offers' }),
  ]);
  return { title: t('ofSeller', { name: seller.name }) };
}

export default async function SellerOffersPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const { sellerId } = await params;
  const query = await searchParams;
  const filter = offerFilterFrom(query);
  const path = sellerPath(sellerId, '/offers');
  const [claims, seller, { offers, nextCursor }, languages, t, format] = await Promise.all([
    requireStaff(locale, path),
    loadSeller(locale, sellerId),
    loadSellerOffers(locale, sellerId, filter),
    loadLanguages(locale),
    getTranslations('admin.offers'),
    getFormatter(),
  ]);
  const products = await loadProductsByIds(
    locale,
    offers.map((offer) => offer.productId),
  );
  const order = languageOrder(locale, languages);
  const nameOf = (productId: string): string => {
    const product = products.get(productId);
    return product === undefined
      ? t('unknownProduct')
      : (pickText(product.translations, order)?.text.name ?? t('unknownProduct'));
  };

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href={sellerPath(seller.id)} className="text-label text-primary hover:underline">
            {seller.name}
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-h2">{t('title')}</h2>
            <SellerStatusBadge status={seller.status} />
          </div>
          <p className="mt-1 text-body-sm text-muted-foreground">{t('intro')}</p>
        </div>
        {isAdmin(claims.roles) && (
          <div className="flex flex-wrap gap-2">
            <ExportLink href={sellerOffersExportHref(seller.id, { status: filter.status })} />
            <Link
              href={sellerPath(seller.id, '/offers/import')}
              className={buttonVariants({ variant: 'outline' })}
            >
              {t('importLink')}
            </Link>
            {seller.status === 'active' && (
              <Link href={sellerPath(seller.id, '/offers/new')} className={buttonVariants()}>
                {t('new')}
              </Link>
            )}
          </div>
        )}
      </div>
      {isAdmin(claims.roles) && seller.status !== 'active' && (
        <p className="rounded-lg border bg-muted/40 p-4 text-body-sm">{t('sellerNotActive')}</p>
      )}
      <ExportFailed status={query.export} />
      <OfferFilterForm path={path} filter={filter} />
      {offers.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-body-sm text-muted-foreground">
          {t('empty')}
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
                    href={sellerPath(seller.id, `/offers/${offer.id}`)}
                    className="text-title hover:underline"
                  >
                    {nameOf(offer.productId)}
                  </Link>
                  <OfferStatusBadge status={offer.status} />
                </div>
                <p className="text-body-sm text-muted-foreground">
                  <bdi>{price(offer.unitPrice, locale)}</bdi> ·{' '}
                  {t('available', { n: format.number(offer.stock.available, 'integer') })} ·{' '}
                  {t('tiersCount', {
                    count: offer.priceTiers.length,
                    n: format.number(offer.priceTiers.length, 'integer'),
                  })}
                </p>
              </div>
              <Link
                href={sellerPath(seller.id, `/offers/${offer.id}`)}
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
              >
                {t('open')}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {nextCursor !== null && (
        <p>
          <Link
            href={sellerOffersHref(seller.id, filter, nextCursor)}
            className={buttonVariants({ variant: 'outline' })}
          >
            {t('more')}
          </Link>
        </p>
      )}
    </>
  );
}
