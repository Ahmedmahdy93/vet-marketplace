import { Info, PauseCircle } from 'lucide-react';
import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { SubmitOnChangeSelect } from '@/components/forms/submit-on-change-select';
import {
  QuoteRequestForm,
  type RequestItemView,
  type StoreView,
} from '@/components/quotes/quote-forms';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { publicCategoryPath } from '@/lib/catalog/public';
import { cartPath } from '@/lib/orders/forms';
import { loadCart } from '@/lib/orders/server';
import { organizationPath } from '@/lib/organizations/forms';
import { loadAddresses, loadRegions } from '@/lib/organizations/server';
import { requestQuotes } from '@/lib/quotes/actions';
import {
  chosenAddress,
  type DraftItem,
  draftItemsFromCart,
  MAX_QUOTE_ITEMS,
  newQuoteRequestPath,
  quoteSourceFrom,
  quotesPath,
  sourceParams,
  storeChoices,
} from '@/lib/quotes/forms';
import { loadCandidateOffers, quotesEnabled } from '@/lib/quotes/server';
import { loadPublicProductsByIds } from '@/lib/seller/server';

interface PageProps {
  params: Promise<{ locale: string; organizationId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'buyer.quotes.new' });
  return { title: t('title') };
}

/**
 * A new request for quote, for the cart's products or one product from its page: the address it
 * goes to (the stores that can answer depend on its governorate), the packs wanted, the stores
 * asked and a note. Large orders are the point, so no store's minimums apply to a quote.
 */
export default async function NewQuoteRequestPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const { organizationId } = await params;
  const query = await searchParams;
  const source = quoteSourceFrom(query);
  const [t, enabled, addresses, regions, format] = await Promise.all([
    getTranslations('buyer.quotes.new'),
    quotesEnabled(locale),
    loadAddresses(locale, organizationId),
    loadRegions(locale),
    getFormatter(),
  ]);

  const heading = (
    <div>
      <p className="text-body-sm">
        <Link
          href={quotesPath(organizationId)}
          className="text-primary underline-offset-4 hover:underline"
        >
          {t('back')}
        </Link>
      </p>
      <h2 className="mt-1 text-h2">{t('title')}</h2>
      <p className="mt-1 max-w-prose text-body-sm text-muted-foreground">{t('intro')}</p>
    </div>
  );
  const notice = (text: string, link?: { href: string; label: string }) => (
    <div className="rounded-lg border border-dashed p-6 text-center">
      <p className="text-body-sm text-muted-foreground">{text}</p>
      {link !== undefined && (
        <Link href={link.href} className={buttonVariants({ className: 'mt-4' })}>
          {link.label}
        </Link>
      )}
    </div>
  );

  if (!enabled) {
    return (
      <>
        {heading}
        <Alert variant="warning" icon={<PauseCircle />}>
          <AlertDescription>{t('paused')}</AlertDescription>
        </Alert>
      </>
    );
  }
  if (source === undefined) {
    return (
      <>
        {heading}
        {notice(t('howToStart'), { href: cartPath(organizationId), label: t('openCart') })}
      </>
    );
  }

  let drafts: DraftItem[];
  let cartAddressId: string | null = null;
  let leftOut = 0;
  if (source.kind === 'cart') {
    const cart = await loadCart(locale, organizationId);
    const lines = cart.groups.flatMap((group) => group.lines);
    drafts = draftItemsFromCart(lines);
    leftOut = new Set(lines.map((line) => line.productId)).size - drafts.length;
    cartAddressId = cart.addressId;
  } else {
    drafts = [{ productId: source.productId, quantity: source.quantity }];
  }
  if (drafts.length === 0) {
    return (
      <>
        {heading}
        {notice(t('emptyCart'), { href: publicCategoryPath(), label: t('browse') })}
      </>
    );
  }
  const address = chosenAddress(addresses, query, cartAddressId);
  if (address === undefined) {
    return (
      <>
        {heading}
        {notice(t('noAddress'), {
          href: organizationPath(organizationId, '/addresses/new'),
          label: t('addAddress'),
        })}
      </>
    );
  }

  const regionName = new Map(regions.map((region) => [region.code, region.name]));
  const productIds = drafts.map((draft) => draft.productId);
  const [products, offers] = await Promise.all([
    loadPublicProductsByIds(locale, productIds),
    loadCandidateOffers(locale, organizationId, productIds, address.regionCode),
  ]);
  // A product taken off the catalog since it went in the cart can no longer be asked about.
  const items: RequestItemView[] = drafts.flatMap((draft) => {
    const product = products.get(draft.productId);
    if (product === undefined) return [];
    return [
      {
        productId: draft.productId,
        name: product.name,
        language: product.language,
        pack:
          product.pack === null
            ? undefined
            : `${format.number(product.pack.quantity, 'integer')} ${product.pack.unitName}`,
        quantity: draft.quantity,
      },
    ];
  });
  const unpublished = drafts.length - items.length;
  const stores: StoreView[] = storeChoices(offers).map((store) => ({
    sellerId: store.sellerId,
    name: store.name,
    isPlatform: store.isPlatform,
    covers: store.productIds.length,
  }));
  const addressText = (candidate: (typeof addresses)[number]) =>
    [candidate.label, candidate.addressLine, candidate.city, regionName.get(candidate.regionCode)]
      .filter((part) => part !== null && part !== undefined && part !== '')
      .join('، ');

  return (
    <>
      {heading}
      {(leftOut > 0 || unpublished > 0) && (
        <Alert variant="warning" icon={<Info />}>
          <AlertDescription>
            {leftOut > 0 &&
              t('tooMany', {
                max: format.number(MAX_QUOTE_ITEMS, 'integer'),
                count: leftOut,
                n: format.number(leftOut, 'integer'),
              })}
            {leftOut > 0 && unpublished > 0 && ' '}
            {unpublished > 0 &&
              t('unpublished', {
                count: unpublished,
                n: format.number(unpublished, 'integer'),
              })}
          </AlertDescription>
        </Alert>
      )}
      <section aria-labelledby="quote-address" className="space-y-3 rounded-xl border bg-card p-4">
        <h3 id="quote-address" className="text-h3">
          {t('address')}
        </h3>
        <p className="text-body-sm text-muted-foreground">{t('addressHint')}</p>
        {/* A GET form, sent as soon as another address is picked: the stores that can answer
            depend on the address's governorate, and the request below goes to the address shown. */}
        <form
          method="get"
          action={`/${locale}${newQuoteRequestPath(organizationId)}`}
          className="flex flex-wrap items-end gap-3"
        >
          {Object.entries(sourceParams(source)).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <div className="flex min-w-64 flex-1 flex-col gap-1.5">
            <label htmlFor="quote-address-id" className="sr-only">
              {t('address')}
            </label>
            <SubmitOnChangeSelect id="quote-address-id" name="addressId" defaultValue={address.id}>
              {addresses.map((candidate) => (
                <option key={candidate.id} value={candidate.id}>
                  {addressText(candidate)}
                </option>
              ))}
            </SubmitOnChangeSelect>
          </div>
          <button type="submit" className={buttonVariants({ variant: 'outline' })}>
            {t('changeAddress')}
          </button>
        </form>
      </section>
      {items.length === 0 ? (
        notice(t('nothingToAsk'))
      ) : stores.length === 0 ? (
        notice(t('noStores', { region: regionName.get(address.regionCode) ?? address.regionCode }))
      ) : (
        <QuoteRequestForm
          key={address.id}
          items={items}
          stores={stores}
          addressId={address.id}
          action={requestQuotes.bind(null, locale, organizationId)}
        />
      )}
    </>
  );
}
