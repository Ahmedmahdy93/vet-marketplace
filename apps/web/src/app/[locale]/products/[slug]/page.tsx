import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { ProductView } from '@/components/analytics/product-view';
import { QuoteInvite } from '@/components/quotes/quote-invite';
import { Breadcrumbs, type BreadcrumbItem } from '@/components/storefront/breadcrumbs';
import { OffersSection } from '@/components/storefront/offers-section';
import { ProductGallery } from '@/components/storefront/product-gallery';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Link, permanentRedirect } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { currentClaims, signInHref } from '@/lib/auth/server';
import {
  alternatesFor,
  breadcrumbJsonLd,
  jsonLdScript,
  localizedUrlPath,
  metaDescription,
  paragraphs,
  productJsonLd,
  publicCategoryPath,
  publicProductPath,
  slugParam,
} from '@/lib/catalog/public';
import { loadPublicProduct } from '@/lib/catalog/public-server';
import { loadOffers } from '@/lib/offers/server';
import { organizationsToOrderFor } from '@/lib/orders/server';
import { quotesEnabled } from '@/lib/quotes/server';
import { currentRegion } from '@/lib/region/server';
import { webUrl } from '@/lib/web-url';

interface PageProps {
  params: Promise<{ locale: string; slug: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const slug = slugParam((await params).slug);
  const product = await loadPublicProduct(locale, slug);
  if (product.slug !== slug) return {}; // the page redirects to the current address
  const description = metaDescription(product.description);
  return {
    title: product.name,
    ...(description !== undefined && { description }),
    alternates: alternatesFor(locale, product.slugs, publicProductPath),
    openGraph: {
      type: 'website',
      title: product.name,
      ...(description !== undefined && { description }),
      images: product.images.map((image) => image.url),
    },
  };
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[minmax(10rem,1fr)_2fr] sm:gap-4">
      <dt className="text-label text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-body">{children}</dd>
    </div>
  );
}

/**
 * A published product as buyers and search engines see it, with the sellers' offers in the
 * buyer's governorate. An old address (a renamed slug) redirects for good to the current one.
 */
export default async function ProductPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const slug = slugParam((await params).slug);
  const product = await loadPublicProduct(locale, slug);
  if (product.slug !== slug) {
    permanentRedirect({ href: publicProductPath(product.slug), locale });
  }
  const region = await currentRegion(locale);
  const [t, claims, format, offers] = await Promise.all([
    getTranslations('catalog'),
    currentClaims(),
    getFormatter(),
    loadOffers(locale, product.id, region?.code),
  ]);
  // A signed-in person orders for one of their organizations, chosen on each offer.
  const orderingFor =
    claims === undefined
      ? undefined
      : (await organizationsToOrderFor(locale)).map(({ id, name }) => ({ id, name }));
  // Large quantities can be quoted by the stores that sell the product, while quotes are on.
  const askFor =
    orderingFor !== undefined &&
    orderingFor.length > 0 &&
    offers.length > 0 &&
    (await quotesEnabled(locale))
      ? orderingFor
      : [];
  const crumbs: BreadcrumbItem[] = [
    { name: t('breadcrumbs.home'), href: '/' },
    { name: t('categories.title'), href: publicCategoryPath() },
    { name: product.category.name, href: publicCategoryPath(product.category.slug) },
    { name: product.name },
  ];
  const texts = paragraphs(product.description);
  const base = webUrl();
  const url =
    base === undefined
      ? undefined
      : `${base}${localizedUrlPath(locale, publicProductPath(product.slug))}`;

  return (
    <article className="mx-auto w-full max-w-7xl px-4 py-8 md:px-6 md:py-12">
      <ProductView productId={product.id} />
      <Breadcrumbs label={t('breadcrumbs.label')} items={crumbs} />
      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <ProductGallery images={product.images} name={product.name} />
        <div className="min-w-0">
          {product.brand !== null && (
            <p className="text-label text-primary">{product.brand.name}</p>
          )}
          <h1 className="mt-1 text-h1" lang={product.language}>
            {product.name}
          </h1>
          {product.pack !== null && (
            <p className="mt-2 text-body-lg text-muted-foreground">
              {t('product.pack', {
                quantity: format.number(product.pack.quantity, 'integer'),
                unit: product.pack.unitName,
              })}
            </p>
          )}
          {product.species.length > 0 && (
            <ul aria-label={t('product.species')} className="mt-3 flex flex-wrap gap-2">
              {product.species.map((species) => (
                <li key={species.code}>
                  <Badge variant="neutral">{species.name}</Badge>
                </li>
              ))}
            </ul>
          )}
          <OffersSection
            offers={offers}
            region={region}
            locale={locale}
            orderingFor={orderingFor}
          />
          {askFor.length > 0 && <QuoteInvite productId={product.id} organizations={askFor} />}
          {texts.length > 0 && (
            <div className="mt-6 space-y-3 text-body" lang={product.language}>
              {texts.map((text, index) => (
                <p key={`${String(index)}-${text.slice(0, 16)}`}>{text}</p>
              ))}
            </div>
          )}

          <h2 className="mt-8 text-h3">{t('product.details')}</h2>
          <dl className="mt-3 divide-y rounded-xl border bg-card px-4 [&>div]:py-3">
            <Detail label={t('product.category')}>
              <Link
                href={publicCategoryPath(product.category.slug)}
                className="text-primary hover:underline"
              >
                {product.category.name}
              </Link>
            </Detail>
            {product.brand !== null && (
              <Detail label={t('product.brand')}>{product.brand.name}</Detail>
            )}
            {product.manufacturer !== null && (
              <Detail label={t('product.manufacturer')}>{product.manufacturer.name}</Detail>
            )}
            {product.barcode !== null && (
              <Detail label={t('product.barcode')}>
                <span dir="ltr" className="text-code">
                  {product.barcode}
                </span>
              </Detail>
            )}
            {product.ingredients.length > 0 && (
              <Detail label={t('product.ingredients')}>
                <ul className="space-y-1">
                  {product.ingredients.map((ingredient) => (
                    <li key={ingredient.id}>
                      {ingredient.strength === null
                        ? ingredient.name
                        : t.rich('product.ingredientStrength', {
                            name: ingredient.name,
                            strength: ingredient.strength,
                            // Isolated, so "50 mg" keeps its order inside Arabic text.
                            bdi: (chunks) => <bdi>{chunks}</bdi>,
                          })}
                    </li>
                  ))}
                </ul>
              </Detail>
            )}
            <Detail label={t('product.dispensing.label')}>
              {t(`product.dispensing.${product.dispensingClass}`)}
            </Detail>
            <Detail label={t('product.storage.label')}>
              {t(`product.storage.${product.storageClass}`)}
            </Detail>
          </dl>

          {claims === undefined && (
            <Card className="mt-8">
              <CardHeader>
                <CardTitle>{t('product.clinics.title')}</CardTitle>
                <CardDescription>{t('product.clinics.text')}</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-3">
                <Link href="/sign-up" className={buttonVariants()}>
                  {t('product.clinics.signUp')}
                </Link>
                {/* Back to this product after signing in, where the offers can go in a cart. */}
                <Link
                  href={signInHref(publicProductPath(product.slug))}
                  className={buttonVariants({ variant: 'outline' })}
                >
                  {t('product.clinics.signIn')}
                </Link>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
      {url !== undefined && base !== undefined && (
        <>
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: jsonLdScript(productJsonLd(product, url)) }}
          />
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{
              __html: jsonLdScript(
                breadcrumbJsonLd(
                  crumbs.map((crumb) => ({
                    name: crumb.name,
                    ...(crumb.href !== undefined && {
                      url: `${base}${localizedUrlPath(locale, crumb.href)}`,
                    }),
                  })),
                ),
              ),
            }}
          />
        </>
      )}
    </article>
  );
}
