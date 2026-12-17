import { CircleAlert, Info } from 'lucide-react';
import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { ActionButton } from '@/components/forms/action-button';
import { CartAddressForm, CheckoutForm, QuantityForm } from '@/components/orders/cart-forms';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { publicCategoryPath, publicProductPath } from '@/lib/catalog/public';
import { isZeroAmount, price } from '@/lib/money';
import {
  changeQuantity,
  confirmPrices,
  placeOrders,
  removeLine,
  setCartAddress,
} from '@/lib/orders/actions';
import {
  cartIssues,
  type CartIssue,
  lineIssues,
  priceChanges,
  reorderNoteFrom,
  sellerIssues,
} from '@/lib/orders/forms';
import { type CartLine, loadCart } from '@/lib/orders/server';
import { organizationPath } from '@/lib/organizations/forms';
import { loadAddresses, loadOrganization, loadRegions } from '@/lib/organizations/server';
import { quoteForCartHref } from '@/lib/quotes/forms';
import { quotesEnabled } from '@/lib/quotes/server';

interface PageProps {
  params: Promise<{ locale: string; organizationId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'buyer.cart' });
  return { title: t('title') };
}

function Issues({ issues }: { issues: readonly CartIssue[] }) {
  if (issues.length === 0) return null;
  return (
    <ul className="space-y-1 text-body-sm text-warning">
      {issues.map((issue) => (
        <li key={`${issue.code}-${issue.detail}`} className="flex gap-1.5">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>{issue.detail}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * The person's cart in the organization: one group per seller, each becoming one order, with what
 * stops a checkout said where it applies (a line, a seller, the whole cart). The checkout at the
 * bottom picks a payment method per seller and places every order at once.
 */
export default async function CartPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const { organizationId } = await params;
  const note = reorderNoteFrom(await searchParams);
  const [organization, cart, addresses, regions, quotesOn, t, format] = await Promise.all([
    loadOrganization(locale, organizationId),
    loadCart(locale, organizationId),
    loadAddresses(locale, organizationId),
    loadRegions(locale),
    quotesEnabled(locale),
    getTranslations('buyer.cart'),
    getFormatter(),
  ]);
  const regionName = new Map(regions.map((region) => [region.code, region.name]));
  const addressText = (address: (typeof addresses)[number]) =>
    [address.label, address.addressLine, address.city, regionName.get(address.regionCode)]
      .filter((part) => part !== null && part !== undefined && part !== '')
      .join('، ');
  const changes = priceChanges(cart.groups.flatMap((group) => group.lines));
  const packText = ({ product }: CartLine) => {
    const quantity = product?.packQuantity ?? null;
    const unit = product?.packUnit ?? null;
    return quantity !== null && unit !== null
      ? `${format.number(quantity, 'integer')} ${unit}`
      : undefined;
  };
  const lineName = (line: CartLine) => line.product?.name ?? t('unknownProduct');

  return (
    <>
      <div>
        <h2 className="text-h2">{t('title')}</h2>
        <p className="mt-1 text-body-sm text-muted-foreground">{t('intro')}</p>
      </div>
      {note !== undefined && (
        <Alert variant={note.skipped > 0 ? 'warning' : 'success'} icon={<Info />}>
          <AlertDescription>
            {t('reordered', { count: note.added, n: format.number(note.added, 'integer') })}
            {note.skipped > 0 && (
              <>
                {' '}
                {t('reorderSkipped', {
                  count: note.skipped,
                  n: format.number(note.skipped, 'integer'),
                })}
              </>
            )}
          </AlertDescription>
        </Alert>
      )}
      {cart.lineCount === 0 ? (
        <div className="rounded-lg border border-dashed p-6 text-center">
          <p className="text-body-sm text-muted-foreground">{t('empty')}</p>
          <Link href={publicCategoryPath()} className={buttonVariants({ className: 'mt-4' })}>
            {t('browse')}
          </Link>
        </div>
      ) : (
        <>
          <section
            aria-labelledby="cart-address"
            className="space-y-3 rounded-xl border bg-card p-4"
          >
            <h3 id="cart-address" className="text-h3">
              {t('address')}
            </h3>
            {addresses.length === 0 ? (
              <p className="text-body-sm">
                {t('noAddress')}{' '}
                <Link
                  href={organizationPath(organization.id, '/addresses/new')}
                  className="text-primary underline-offset-4 hover:underline"
                >
                  {t('addAddress')}
                </Link>
              </p>
            ) : (
              <CartAddressForm
                addresses={addresses.map((address) => ({
                  id: address.id,
                  text: addressText(address),
                }))}
                addressId={cart.addressId}
                action={setCartAddress.bind(null, locale, organization.id)}
              />
            )}
          </section>

          <Issues issues={cartIssues(cart.issues)} />
          {cart.issues.some((issue) => issue.code === 'checkout.buyer_not_verified') && (
            <p className="text-body-sm">
              <Link
                href={organizationPath(organization.id, '/verification')}
                className="text-primary underline-offset-4 hover:underline"
              >
                {t('askVerification')}
              </Link>
            </p>
          )}
          {changes.length > 0 && (
            <Alert variant="warning" icon={<CircleAlert />}>
              <AlertDescription>
                {t('pricesChanged', {
                  count: changes.length,
                  n: format.number(changes.length, 'integer'),
                })}
              </AlertDescription>
              <ActionButton
                variant="outline"
                size="sm"
                action={confirmPrices.bind(null, locale, organization.id, changes)}
              >
                {t('acceptPrices')}
              </ActionButton>
            </Alert>
          )}

          {cart.groups.map((group) => (
            <section
              key={group.seller.id}
              aria-label={group.seller.name ?? t('unknownSeller')}
              className="rounded-xl border bg-card"
            >
              <div className="flex flex-wrap items-start justify-between gap-2 border-b p-4">
                <div>
                  <h3 className="text-title">{group.seller.name ?? t('unknownSeller')}</h3>
                  <p className="text-body-sm text-muted-foreground">
                    {group.delivery === null
                      ? t('noDelivery')
                      : isZeroAmount(group.delivery.fee)
                        ? t(`delivery.${group.delivery.mode}`, { fee: t('free') })
                        : t(`delivery.${group.delivery.mode}`, {
                            fee: price(group.delivery.fee, locale),
                          })}
                  </p>
                  {!isZeroAmount(group.seller.minOrderValue) && (
                    <p className="text-body-sm text-muted-foreground">
                      {t('minOrderValue', { amount: price(group.seller.minOrderValue, locale) })}
                    </p>
                  )}
                </div>
                <Issues issues={sellerIssues(cart.issues, group.seller.id)} />
              </div>
              <ul className="divide-y">
                {group.lines.map((line) => {
                  const pack = packText(line);
                  return (
                    <li key={line.id} className="space-y-3 p-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          {line.product === null ? (
                            <p className="text-title">{lineName(line)}</p>
                          ) : (
                            <Link
                              href={publicProductPath(line.product.slug)}
                              lang={line.product.language}
                              className="text-title hover:underline"
                            >
                              {line.product.name}
                            </Link>
                          )}
                          <p className="text-body-sm text-muted-foreground">
                            {pack !== undefined && <bdi>{pack} · </bdi>}
                            <bdi>{t('unitPrice', { price: price(line.unitPrice, locale) })}</bdi>
                            {line.tierMinQuantity !== null && (
                              <>
                                {' · '}
                                {t('tierPrice', {
                                  count: line.tierMinQuantity,
                                  n: format.number(line.tierMinQuantity, 'integer'),
                                })}
                              </>
                            )}
                          </p>
                          {!line.orderable && (
                            <p className="text-body-sm text-warning">{t('notSold')}</p>
                          )}
                        </div>
                        <p className="text-title">
                          <bdi>{price(line.lineTotal, locale)}</bdi>
                        </p>
                      </div>
                      <Issues issues={lineIssues(cart.issues, line.id)} />
                      <QuantityForm
                        quantity={line.quantity}
                        minQuantity={line.minOrderQuantity}
                        orderable={line.orderable}
                        productName={lineName(line)}
                        productId={line.productId}
                        offerId={line.offerId}
                        action={changeQuantity.bind(null, locale, organization.id, line.id)}
                        remove={removeLine.bind(null, locale, organization.id, line.id)}
                      />
                    </li>
                  );
                })}
              </ul>
              <dl className="space-y-1 border-t p-4 text-body-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">{t('subtotal')}</dt>
                  <dd>
                    <bdi>{price(group.subtotal, locale)}</bdi>
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">{t('deliveryFee')}</dt>
                  <dd>
                    {group.delivery === null ? (
                      t('unknown')
                    ) : (
                      <bdi>{price(group.delivery.fee, locale)}</bdi>
                    )}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 text-title">
                  <dt>{t('sellerTotal')}</dt>
                  <dd>
                    {group.total === null ? t('unknown') : <bdi>{price(group.total, locale)}</bdi>}
                  </dd>
                </div>
              </dl>
            </section>
          ))}

          <section
            aria-labelledby="cart-checkout"
            className="space-y-4 rounded-xl border bg-card p-4"
          >
            <h3 id="cart-checkout" className="text-h3">
              {t('checkout')}
            </h3>
            <dl className="space-y-1 text-body-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">{t('itemsTotal')}</dt>
                <dd>
                  <bdi>{price(cart.itemsTotal, locale)}</bdi>
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">{t('deliveryTotal')}</dt>
                <dd>
                  {cart.deliveryTotal === null ? (
                    t('unknown')
                  ) : (
                    <bdi>{price(cart.deliveryTotal, locale)}</bdi>
                  )}
                </dd>
              </div>
              <div className="flex justify-between gap-4 text-h3">
                <dt>{t('total')}</dt>
                <dd>
                  {cart.total === null ? t('unknown') : <bdi>{price(cart.total, locale)}</bdi>}
                </dd>
              </div>
            </dl>
            <p className="text-body-sm text-muted-foreground">
              {t('ordersNote', {
                count: cart.groups.length,
                n: format.number(cart.groups.length, 'integer'),
              })}
            </p>
            <CheckoutForm
              groups={cart.groups.map((group) => ({
                sellerId: group.seller.id,
                sellerName: group.seller.name ?? t('unknownSeller'),
                paymentMethods: group.paymentMethods,
                total: group.total === null ? null : price(group.total, locale),
              }))}
              addressId={cart.addressId}
              idempotencyKey={crypto.randomUUID()}
              canCheckOut={cart.canCheckOut}
              organizationId={organization.id}
              lineCount={cart.groups.reduce((count, group) => count + group.lines.length, 0)}
              action={placeOrders.bind(
                null,
                locale,
                organization.id,
                cart.groups.map((group) => group.seller.id),
              )}
            />
          </section>

          {quotesOn && (
            <section
              aria-labelledby="cart-quote"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed p-4"
            >
              <div className="min-w-0 max-w-prose space-y-1">
                <h3 id="cart-quote" className="text-title">
                  {t('quote.title')}
                </h3>
                <p className="text-body-sm text-muted-foreground">{t('quote.text')}</p>
              </div>
              <Link
                href={quoteForCartHref(organization.id)}
                className={buttonVariants({ variant: 'outline' })}
              >
                {t('quote.link')}
              </Link>
            </section>
          )}
        </>
      )}
    </>
  );
}
