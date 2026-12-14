import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { OfferFilterForm } from '@/components/sellers/offer-filter-form';
import { OfferStatusBadge } from '@/components/sellers/status-badges';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { requireStaff } from '@/lib/admin/server';
import { languageOrder, pickText } from '@/lib/catalog/forms';
import { loadLanguages } from '@/lib/catalog/server';
import { price } from '@/lib/money';
import { offerFilterFrom, offersHref, offersPath, sellerPath } from '@/lib/sellers/forms';
import { loadOffers, loadProductsByIds, loadSellerNames, loadSellers } from '@/lib/sellers/server';

interface PageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'admin.offers' });
  return { title: t('all') };
}

/** Every seller's offers in one list, for operations staff to see what buyers can buy. */
export default async function AllOffersPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const filter = offerFilterFrom(await searchParams);
  const [{ offers, nextCursor }, sellersPage, languages, t, format] = await Promise.all([
    loadOffers(locale, filter),
    loadSellers(locale, {}),
    loadLanguages(locale),
    getTranslations('admin.offers'),
    getFormatter(),
  ]);
  await requireStaff(locale, offersPath());
  const sellerNames = new Map(sellersPage.sellers.map((seller) => [seller.id, seller.name]));
  const [products, moreNames] = await Promise.all([
    loadProductsByIds(
      locale,
      offers.map((offer) => offer.productId),
    ),
    loadSellerNames(
      locale,
      offers.flatMap((offer) => (sellerNames.has(offer.sellerId) ? [] : [offer.sellerId])),
    ),
  ]);
  for (const [id, name] of moreNames) sellerNames.set(id, name);
  const order = languageOrder(locale, languages);
  const nameOf = (productId: string): string => {
    const product = products.get(productId);
    return product === undefined
      ? t('unknownProduct')
      : (pickText(product.translations, order)?.text.name ?? t('unknownProduct'));
  };

  return (
    <>
      <div>
        <h2 className="text-h2">{t('all')}</h2>
        <p className="mt-1 text-body-sm text-muted-foreground">{t('allIntro')}</p>
      </div>
      <OfferFilterForm path={offersPath()} filter={filter} sellers={sellersPage.sellers} />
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
                    href={sellerPath(offer.sellerId, `/offers/${offer.id}`)}
                    className="text-title hover:underline"
                  >
                    {nameOf(offer.productId)}
                  </Link>
                  <OfferStatusBadge status={offer.status} />
                </div>
                <p className="text-body-sm text-muted-foreground">
                  <Link href={sellerPath(offer.sellerId)} className="hover:underline">
                    {sellerNames.get(offer.sellerId) ?? t('unknownSeller')}
                  </Link>{' '}
                  · <bdi>{price(offer.unitPrice, locale)}</bdi> ·{' '}
                  {t('available', { n: format.number(offer.stock.available, 'integer') })}
                </p>
              </div>
              <Link
                href={sellerPath(offer.sellerId, `/offers/${offer.id}`)}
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
            href={offersHref(filter, nextCursor)}
            className={buttonVariants({ variant: 'outline' })}
          >
            {t('more')}
          </Link>
        </p>
      )}
    </>
  );
}
