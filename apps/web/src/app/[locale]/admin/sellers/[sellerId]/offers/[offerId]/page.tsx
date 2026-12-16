import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { ActionButton } from '@/components/forms/action-button';
import { OfferForm } from '@/components/sellers/offer-form';
import { OfferStatusBadge, SellerStatusBadge } from '@/components/sellers/status-badges';
import { StockForm } from '@/components/sellers/stock-form';
import { DetailItem } from '@/components/detail-item';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { isAdmin } from '@/lib/admin/forms';
import { requireStaff } from '@/lib/admin/server';
import { languageOrder, pickText, productsPath } from '@/lib/catalog/forms';
import { loadLanguages } from '@/lib/catalog/server';
import { price } from '@/lib/money';
import { loadRegions } from '@/lib/region/server';
import { commandOffer, saveOffer, setOfferStock } from '@/lib/sellers/actions';
import { offerCommandsFor, offerValuesOf, sellerPath } from '@/lib/sellers/forms';
import { loadOffer, loadProductsByIds, loadSeller } from '@/lib/sellers/server';
import { receiptsHref } from '@/lib/stock/forms';

interface PageProps {
  params: Promise<{ locale: string; sellerId: string; offerId: string }>;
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

export default async function OfferPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const { sellerId, offerId } = await params;
  const [claims, seller, offer, languages, regions, t, tAdmin, format] = await Promise.all([
    requireStaff(locale, sellerPath(sellerId, `/offers/${offerId}`)),
    loadSeller(locale, sellerId),
    loadOffer(locale, sellerId, offerId),
    loadLanguages(locale),
    loadRegions(locale),
    getTranslations('admin.offers'),
    getTranslations('admin'),
    getFormatter(),
  ]);
  const product = (await loadProductsByIds(locale, [offer.productId])).get(offer.productId);
  const order = languageOrder(locale, languages);
  const name =
    product === undefined
      ? t('unknownProduct')
      : (pickText(product.translations, order)?.text.name ?? t('unknownProduct'));
  const editable = isAdmin(claims.roles);
  const live = offer.status !== 'withdrawn';
  const regionNames = new Map(regions.map((region) => [region.code, region.name]));
  const commands = offerCommandsFor(offer.status);

  return (
    <>
      <div>
        <Link
          href={sellerPath(seller.id, '/offers')}
          className="text-label text-primary hover:underline"
        >
          {t('ofSeller', { name: seller.name })}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-h2">{name}</h2>
          <OfferStatusBadge status={offer.status} />
        </div>
        <p className="mt-1 text-body-sm text-muted-foreground">
          {product !== undefined && (
            <>
              <Link href={productsPath(`/${product.id}`)} className="hover:underline">
                {t('openProduct')}
              </Link>{' '}
              ·{' '}
            </>
          )}
          {t('createdOn', { date: format.dateTime(new Date(offer.createdAt), 'long') })}
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t('visibility.title')}</CardTitle>
          <CardDescription>{t('visibility.intro')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <dl className="grid gap-4 sm:grid-cols-2">
            <DetailItem label={t('visibility.sellerStatus')}>
              {offer.sellerStatus === null ? (
                <span className="text-muted-foreground">{t('visibility.sellerUnknown')}</span>
              ) : (
                <SellerStatusBadge status={offer.sellerStatus} />
              )}
            </DetailItem>
            <DetailItem label={t('visibility.regions')}>
              {offer.regionCodes.length === 0
                ? t('visibility.hidden')
                : offer.regionCodes
                    .map((code) => regionNames.get(code) ?? code)
                    .join(t('visibility.separator'))}
            </DetailItem>
          </dl>
          {editable && commands.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {commands.map((command) => (
                <ActionButton
                  key={command}
                  action={commandOffer.bind(
                    null,
                    locale,
                    seller.id,
                    offer.id,
                    command,
                    offer.version,
                  )}
                  variant={command === 'withdraw' ? 'destructive' : 'outline'}
                  confirmMessage={
                    command === 'withdraw' ? t('commands.confirmWithdraw') : undefined
                  }
                >
                  {t(`commands.${command}`)}
                </ActionButton>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('stock.title')}</CardTitle>
          <CardDescription>{t('stock.intro')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <dl className="grid gap-4 sm:grid-cols-4">
            <DetailItem label={t('stock.onHand')} ltr>
              {format.number(offer.stock.onHand, 'integer')}
            </DetailItem>
            <DetailItem label={t('stock.reserved')} ltr>
              {format.number(offer.stock.reserved, 'integer')}
            </DetailItem>
            <DetailItem label={t('stock.availableLabel')} ltr>
              {format.number(offer.stock.available, 'integer')}
            </DetailItem>
            <DetailItem label={t('stock.threshold')} ltr>
              {format.number(offer.stock.lowStockThreshold, 'integer')}
            </DetailItem>
            {seller.isPlatform && (
              <DetailItem label={t('stock.averageCost')}>
                {offer.stock.averageCost === null ? (
                  <span className="text-muted-foreground">{t('stock.noCost')}</span>
                ) : (
                  <bdi>{price(offer.stock.averageCost, locale)}</bdi>
                )}
              </DetailItem>
            )}
          </dl>
          {seller.isPlatform && live && (
            <p className="text-body-sm">
              <Link
                href={receiptsHref({ offerId: offer.id })}
                className="text-primary hover:underline"
              >
                {t('stock.receipts')}
              </Link>
            </p>
          )}
          {editable && live && (
            <StockForm
              onHand={offer.stock.onHand}
              action={setOfferStock.bind(null, locale, seller.id, offer.id)}
            />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('details')}</CardTitle>
          <CardDescription>
            {!editable ? tAdmin('readOnly') : live ? t('detailsIntro') : t('withdrawnIntro')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="mb-4 text-body-sm text-muted-foreground">
            {t('priceNow', { price: price(offer.unitPrice, locale) })}
          </p>
          <OfferForm
            offer={{ ...offerValuesOf(offer), version: offer.version }}
            action={saveOffer.bind(null, locale, seller.id, offer.id)}
            readOnly={!editable || !live}
          />
        </CardContent>
      </Card>
    </>
  );
}
