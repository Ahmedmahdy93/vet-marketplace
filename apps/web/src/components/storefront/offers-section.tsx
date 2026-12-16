import { getFormatter, getTranslations } from 'next-intl/server';
import { AddToCartForm } from '@/components/orders/add-to-cart-form';
import { RegionPicker } from '@/components/region-picker';
import { Badge } from '@/components/ui/badge';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { isZeroAmount, price } from '@/lib/money';
import type { Offer } from '@/lib/offers/server';
import { addToCart } from '@/lib/orders/actions';
import type { Region } from '@/lib/region/server';
import { cn } from '@/lib/utils';

interface OffersSectionProps {
  offers: readonly Offer[];
  region: Region | undefined;
  locale: Locale;
  /**
   * For a signed-in person, the organizations they order for: each offer in stock gets a form
   * that puts it in a cart. Left out for visitors, who are invited to sign up instead.
   */
  orderingFor?: readonly { readonly id: string; readonly name: string }[] | undefined;
}

/**
 * The sellers' offers on a product, in the API's order (in stock, lowest price, seller rating).
 * With a governorate chosen, only sellers that deliver there, each with its delivery mode and
 * fee; without one, every seller's offer and a picker.
 */
export async function OffersSection({ offers, region, locale, orderingFor }: OffersSectionProps) {
  const [t, r, b, format] = await Promise.all([
    getTranslations('offers'),
    getTranslations('region'),
    getTranslations('buyer.addToCart'),
    getFormatter(),
  ]);
  const facts = (offer: Offer): string[] => {
    const lines: string[] = [];
    if (offer.minOrderQuantity > 1) {
      lines.push(
        t('minOrderQuantity', {
          count: offer.minOrderQuantity,
          n: format.number(offer.minOrderQuantity, 'integer'),
        }),
      );
    }
    lines.push(
      t('leadTime', { count: offer.leadTimeDays, n: format.number(offer.leadTimeDays, 'integer') }),
    );
    if (offer.delivery !== null) {
      lines.push(
        isZeroAmount(offer.delivery.fee)
          ? t(`delivery.${offer.delivery.mode}`, { fee: t('delivery.free') })
          : t(`delivery.${offer.delivery.mode}`, {
              fee: t('delivery.fee', { fee: price(offer.delivery.fee, locale) }),
            }),
      );
    }
    if (!isZeroAmount(offer.seller.minOrderValue)) {
      lines.push(t('minOrderValue', { amount: price(offer.seller.minOrderValue, locale) }));
    }
    if (offer.expiryTo !== null) {
      lines.push(t('expiry', { date: format.dateTime(new Date(offer.expiryTo), 'date') }));
    }
    return lines;
  };

  return (
    <section aria-labelledby="offers-title" className="mt-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="offers-title" className="text-h3">
          {t('title')}
        </h2>
        <p className="text-body-sm text-muted-foreground">
          {region === undefined ? t('anywhere') : t('deliveredTo', { region: region.name })}
        </p>
      </div>
      {region === undefined && (
        <div className="mt-3 rounded-lg border bg-muted/40 p-3">
          <p className="text-body-sm">{r('prompt')}</p>
          <RegionPicker className="mt-2" />
        </div>
      )}
      {offers.length === 0 ? (
        <p className="mt-3 rounded-lg border border-dashed px-4 py-3 text-body-sm text-muted-foreground">
          {region === undefined ? t('empty') : t('emptyIn', { region: region.name })}
        </p>
      ) : (
        <ol className="mt-3 space-y-3">
          {offers.map((offer, index) => (
            <li
              key={offer.id}
              className={cn('rounded-xl border bg-card p-4', index === 0 && 'border-primary')}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-title">{offer.seller.name}</p>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {index === 0 && <Badge variant="success">{t('best')}</Badge>}
                    {offer.seller.isPlatform && <Badge variant="outline">{t('platform')}</Badge>}
                    <Badge variant={offer.inStock ? 'neutral' : 'warning'}>
                      {offer.inStock ? t('inStock') : t('outOfStock')}
                    </Badge>
                  </div>
                </div>
                <div className="text-end">
                  <p className="text-h3 text-primary">
                    <bdi>{price(offer.unitPrice, locale)}</bdi>
                  </p>
                  <p className="text-caption text-muted-foreground">{t('perPack')}</p>
                </div>
              </div>
              {offer.priceTiers.length > 0 && (
                <ul aria-label={t('tiers')} className="mt-3 flex flex-wrap gap-2 text-body-sm">
                  {offer.priceTiers.map((tier) => (
                    <li key={tier.minQuantity} className="rounded-md bg-muted px-2 py-1">
                      <bdi>
                        {t('tier', {
                          count: tier.minQuantity,
                          n: format.number(tier.minQuantity, 'integer'),
                          price: price(tier.unitPrice, locale),
                        })}
                      </bdi>
                    </li>
                  ))}
                </ul>
              )}
              <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-body-sm text-muted-foreground">
                {facts(offer).map((line) => (
                  <li key={line}>
                    <bdi>{line}</bdi>
                  </li>
                ))}
              </ul>
              {offer.note !== null && (
                <p
                  lang={offer.noteLanguage ?? undefined}
                  dir="auto"
                  className="mt-3 border-s-2 ps-3 text-body-sm text-muted-foreground"
                >
                  {offer.note}
                </p>
              )}
              {orderingFor !== undefined && orderingFor.length > 0 && offer.inStock && (
                <AddToCartForm
                  organizations={orderingFor}
                  minQuantity={offer.minOrderQuantity}
                  productId={offer.productId}
                  offerId={offer.id}
                  action={addToCart.bind(null, locale, offer.id)}
                />
              )}
            </li>
          ))}
        </ol>
      )}
      {orderingFor?.length === 0 && offers.length > 0 && (
        <p className="mt-3 rounded-lg border bg-muted/40 p-3 text-body-sm">
          {b('noOrganization')}{' '}
          <Link
            href="/organizations/new"
            className="text-primary underline-offset-4 hover:underline"
          >
            {b('createOrganization')}
          </Link>
        </p>
      )}
    </section>
  );
}
