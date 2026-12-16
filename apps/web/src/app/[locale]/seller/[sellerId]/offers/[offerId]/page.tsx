import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { DetailItem } from '@/components/detail-item';
import { ActionButton } from '@/components/forms/action-button';
import { OfferForm } from '@/components/sellers/offer-form';
import { OfferStatusBadge, SellerStatusBadge } from '@/components/sellers/status-badges';
import { StockForm } from '@/components/sellers/stock-form';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { publicProductPath } from '@/lib/catalog/public';
import { price } from '@/lib/money';
import { loadRegions } from '@/lib/region/server';
import { commandMyOffer, saveMyOffer, setMyOfferStock } from '@/lib/seller/actions';
import { myOffersPath } from '@/lib/seller/forms';
import { loadMyOffer, loadMySeller, loadPublicProductsByIds } from '@/lib/seller/server';
import { offerCommandsFor, offerValuesOf } from '@/lib/sellers/forms';

interface PageProps {
  params: Promise<{ locale: string; sellerId: string; offerId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'seller.offers' });
  return { title: t('title') };
}

/** One offer: where buyers see it, the stock count, and its price, tiers and terms. */
export default async function MyOfferPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const { sellerId, offerId } = await params;
  const [seller, offer, regions, t, tOffers, format] = await Promise.all([
    loadMySeller(locale, sellerId),
    loadMyOffer(locale, sellerId, offerId),
    loadRegions(locale),
    getTranslations('seller.offers'),
    getTranslations('admin.offers'),
    getFormatter(),
  ]);
  const product = (await loadPublicProductsByIds(locale, [offer.productId])).get(offer.productId);
  const name = product?.name ?? tOffers('unknownProduct');
  const live = offer.status !== 'withdrawn';
  const regionNames = new Map(regions.map((region) => [region.code, region.name]));
  const commands = offerCommandsFor(offer.status);

  return (
    <>
      <div>
        <Link href={myOffersPath(seller.id)} className="text-label text-primary hover:underline">
          {t('title')}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-h2">{name}</h2>
          <OfferStatusBadge status={offer.status} />
        </div>
        <p className="mt-1 text-body-sm text-muted-foreground">
          {product !== undefined && (
            <>
              <Link href={publicProductPath(product.slug)} className="hover:underline">
                {tOffers('openProduct')}
              </Link>{' '}
              ·{' '}
            </>
          )}
          {tOffers('createdOn', { date: format.dateTime(new Date(offer.createdAt), 'long') })}
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{tOffers('visibility.title')}</CardTitle>
          <CardDescription>{t('visibilityIntro')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <dl className="grid gap-4 sm:grid-cols-2">
            <DetailItem label={t('storeStatus')}>
              <SellerStatusBadge status={offer.sellerStatus ?? seller.status} />
            </DetailItem>
            <DetailItem label={tOffers('visibility.regions')}>
              {offer.regionCodes.length === 0
                ? tOffers('visibility.hidden')
                : offer.regionCodes
                    .map((code) => regionNames.get(code) ?? code)
                    .join(tOffers('visibility.separator'))}
            </DetailItem>
          </dl>
          {commands.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {commands.map((command) => (
                <ActionButton
                  key={command}
                  action={commandMyOffer.bind(
                    null,
                    locale,
                    seller.id,
                    offer.id,
                    command,
                    offer.version,
                  )}
                  variant={command === 'withdraw' ? 'destructive' : 'outline'}
                  confirmMessage={
                    command === 'withdraw' ? tOffers('commands.confirmWithdraw') : undefined
                  }
                >
                  {tOffers(`commands.${command}`)}
                </ActionButton>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{tOffers('stock.title')}</CardTitle>
          <CardDescription>{tOffers('stock.intro')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <dl className="grid gap-4 sm:grid-cols-4">
            <DetailItem label={tOffers('stock.onHand')} ltr>
              {format.number(offer.stock.onHand, 'integer')}
            </DetailItem>
            <DetailItem label={tOffers('stock.reserved')} ltr>
              {format.number(offer.stock.reserved, 'integer')}
            </DetailItem>
            <DetailItem label={tOffers('stock.availableLabel')} ltr>
              {format.number(offer.stock.available, 'integer')}
            </DetailItem>
            <DetailItem label={tOffers('stock.threshold')} ltr>
              {format.number(offer.stock.lowStockThreshold, 'integer')}
            </DetailItem>
          </dl>
          {live && (
            <StockForm
              onHand={offer.stock.onHand}
              action={setMyOfferStock.bind(null, locale, seller.id, offer.id)}
            />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{tOffers('details')}</CardTitle>
          <CardDescription>
            {live ? tOffers('detailsIntro') : tOffers('withdrawnIntro')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="mb-4 text-body-sm text-muted-foreground">
            {tOffers('priceNow', { price: price(offer.unitPrice, locale) })}
          </p>
          <OfferForm
            offer={{ ...offerValuesOf(offer), version: offer.version }}
            action={saveMyOffer.bind(null, locale, seller.id, offer.id)}
            readOnly={!live}
          />
        </CardContent>
      </Card>
    </>
  );
}
