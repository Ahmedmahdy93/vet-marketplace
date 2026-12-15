import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { ReceiptFilterForm } from '@/components/stock/receipt-filter-form';
import { type OfferChoice, ReceiptForm } from '@/components/stock/receipt-form';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { isAdmin } from '@/lib/admin/forms';
import { loadUserNames, requireStaff } from '@/lib/admin/server';
import { languageOrder, pickText } from '@/lib/catalog/forms';
import { loadLanguages } from '@/lib/catalog/server';
import { price } from '@/lib/money';
import { sellerPath, sellersPath } from '@/lib/sellers/forms';
import { loadProductsByIds } from '@/lib/sellers/server';
import { recordReceipt } from '@/lib/stock/actions';
import { receiptFilterFrom, receiptsHref, stockPath, todayValue } from '@/lib/stock/forms';
import { loadPlatformOffers, loadPlatformSeller, loadReceipts } from '@/lib/stock/server';

interface PageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'admin.stock' });
  return { title: t('title') };
}

/**
 * The platform's own shelf: what each offer of its store holds and at what average cost, a form
 * to record a delivery into one, and the append-only log of every receipt.
 */
export default async function StockPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const filter = receiptFilterFrom(await searchParams);
  const [claims, platform, languages, t, format] = await Promise.all([
    requireStaff(locale, stockPath()),
    loadPlatformSeller(locale),
    loadLanguages(locale),
    getTranslations('admin.stock'),
    getFormatter(),
  ]);
  const editable = isAdmin(claims.roles);
  const [offers, { receipts, nextCursor }] = await Promise.all([
    platform === undefined ? Promise.resolve([]) : loadPlatformOffers(locale, platform.id),
    loadReceipts(locale, filter),
  ]);
  const [products, names] = await Promise.all([
    loadProductsByIds(locale, [...offers.map((offer) => offer.productId)]),
    loadUserNames(
      locale,
      receipts.map((receipt) => receipt.recordedBy),
    ),
  ]);
  const order = languageOrder(locale, languages);
  const nameOf = (productId: string): string => {
    const product = products.get(productId);
    return product === undefined
      ? t('unknownProduct')
      : (pickText(product.translations, order)?.text.name ?? t('unknownProduct'));
  };
  const choices: OfferChoice[] = offers.map((offer) => ({
    id: offer.id,
    name: nameOf(offer.productId),
    onHand: offer.stock.onHand,
  }));
  const offerNames = new Map(choices.map((choice) => [choice.id, choice.name]));
  const priceLocale = locale === 'en' ? 'en' : 'ar';

  return (
    <>
      <div>
        <h2 className="text-h2">{t('title')}</h2>
        <p className="mt-1 max-w-prose text-body-sm text-muted-foreground">{t('intro')}</p>
      </div>

      {platform === undefined ? (
        <Card>
          <CardHeader>
            <CardTitle>{t('noStore.title')}</CardTitle>
            <CardDescription>{t('noStore.intro')}</CardDescription>
          </CardHeader>
          <CardContent>
            <Link href={sellersPath()} className={buttonVariants({ variant: 'outline' })}>
              {t('noStore.open')}
            </Link>
          </CardContent>
        </Card>
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle>{t('levels.title')}</CardTitle>
              <CardDescription>
                {t('levels.intro', { name: platform.name })}{' '}
                <Link href={sellerPath(platform.id, '/offers')} className="hover:underline">
                  {t('levels.openOffers')}
                </Link>
              </CardDescription>
            </CardHeader>
            <CardContent>
              {offers.length === 0 ? (
                <p className="text-body-sm text-muted-foreground">{t('levels.empty')}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-body-sm">
                    <thead className="text-start">
                      <tr className="border-b">
                        <th scope="col" className="py-2 pe-3 text-start text-label">
                          {t('levels.product')}
                        </th>
                        <th scope="col" className="py-2 pe-3 text-end text-label">
                          {t('levels.onHand')}
                        </th>
                        <th scope="col" className="py-2 pe-3 text-end text-label">
                          {t('levels.available')}
                        </th>
                        <th scope="col" className="py-2 text-end text-label">
                          {t('levels.averageCost')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {offers.map((offer) => (
                        <tr key={offer.id}>
                          <td className="py-2 pe-3">
                            <Link
                              href={sellerPath(platform.id, `/offers/${offer.id}`)}
                              className="hover:underline"
                            >
                              {nameOf(offer.productId)}
                            </Link>
                          </td>
                          <td dir="ltr" className="py-2 pe-3 text-end text-code">
                            {format.number(offer.stock.onHand, 'integer')}
                          </td>
                          <td dir="ltr" className="py-2 pe-3 text-end text-code">
                            {format.number(offer.stock.available, 'integer')}
                          </td>
                          <td className="py-2 text-end">
                            {offer.stock.averageCost === null ? (
                              <span className="text-muted-foreground">{t('levels.noCost')}</span>
                            ) : (
                              <bdi>{price(offer.stock.averageCost, priceLocale)}</bdi>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          {editable && (
            <Card>
              <CardHeader>
                <CardTitle>{t('form.title')}</CardTitle>
                <CardDescription>{t('form.intro')}</CardDescription>
              </CardHeader>
              <CardContent>
                <ReceiptForm
                  offers={choices}
                  offerId={filter.offerId}
                  today={todayValue()}
                  action={recordReceipt.bind(null, locale)}
                />
              </CardContent>
            </Card>
          )}
        </>
      )}

      <div>
        <h3 className="text-h3">{t('log.title')}</h3>
        <p className="mt-1 text-body-sm text-muted-foreground">{t('log.intro')}</p>
      </div>
      <ReceiptFilterForm
        filter={filter}
        offers={choices.map((choice) => ({ id: choice.id, name: choice.name }))}
      />
      {receipts.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-body-sm text-muted-foreground">
          {t('log.empty')}
        </p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {receipts.map((receipt) => (
            <li key={receipt.id} className="space-y-1 p-4 text-card-foreground">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <p className="text-title">
                  {t('log.line', {
                    n: format.number(receipt.quantity, 'integer'),
                    name: offerNames.get(receipt.offerId) ?? t('unknownOffer'),
                  })}
                </p>
                <time dateTime={receipt.receivedOn} className="text-caption text-muted-foreground">
                  {format.dateTime(new Date(receipt.receivedOn), 'date')}
                </time>
              </div>
              <p className="text-body-sm text-muted-foreground">
                {t('log.cost', { cost: price(receipt.unitCost, priceLocale) })} ·{' '}
                {t('log.after', {
                  n: format.number(receipt.onHandAfter, 'integer'),
                  cost: price(receipt.averageCostAfter, priceLocale),
                })}
                {receipt.reference !== null && (
                  <>
                    {' '}
                    · {t('log.reference')}{' '}
                    <span dir="auto" className="text-code">
                      {receipt.reference}
                    </span>
                  </>
                )}
              </p>
              <p className="text-caption text-muted-foreground">
                {t('log.by', {
                  name: names.get(receipt.recordedBy) ?? t('unknownUser'),
                  date: format.dateTime(new Date(receipt.createdAt), 'long'),
                })}
              </p>
            </li>
          ))}
        </ul>
      )}
      {nextCursor !== null && (
        <p>
          <Link
            href={receiptsHref(filter, nextCursor)}
            className={buttonVariants({ variant: 'outline' })}
          >
            {t('log.more')}
          </Link>
        </p>
      )}
    </>
  );
}
