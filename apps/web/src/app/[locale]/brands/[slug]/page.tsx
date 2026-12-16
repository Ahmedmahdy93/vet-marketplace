import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Breadcrumbs, type BreadcrumbItem } from '@/components/storefront/breadcrumbs';
import { ProductListing } from '@/components/storefront/product-listing';
import { permanentRedirect } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import {
  alternatesFor,
  breadcrumbJsonLd,
  jsonLdScript,
  localizedUrlPath,
  metaDescription,
  publicBrandPath,
  slugParam,
} from '@/lib/catalog/public';
import { loadBrand } from '@/lib/catalog/public-server';
import { currentRegion } from '@/lib/region/server';
import { apiQuery } from '@/lib/search/params';
import { listingParams, searchProducts } from '@/lib/search/server';
import { webUrl } from '@/lib/web-url';

interface PageProps {
  params: Promise<{ locale: string; slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const slug = slugParam((await params).slug);
  const [brand, t] = await Promise.all([
    loadBrand(locale, slug),
    getTranslations({ locale, namespace: 'brands' }),
  ]);
  if (brand.slug !== slug) return {}; // the page redirects to the current address
  return {
    title: brand.name,
    description: metaDescription(brand.description) ?? t('products', { brand: brand.name }),
    alternates: alternatesFor(locale, brand.slugs, publicBrandPath),
  };
}

/**
 * One brand and its published products, with the offers in the buyer's governorate. An old
 * address (a renamed slug) redirects for good to the current one.
 */
export default async function BrandPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const slug = slugParam((await params).slug);
  const brand = await loadBrand(locale, slug);
  if (brand.slug !== slug) {
    permanentRedirect({ href: publicBrandPath(brand.slug), locale });
  }
  const path = publicBrandPath(brand.slug);
  const listing = listingParams(locale, path, await searchParams);
  const region = await currentRegion(locale);
  const [result, t] = await Promise.all([
    searchProducts(locale, apiQuery(listing, { brandId: brand.id, regionCode: region?.code })),
    getTranslations(),
  ]);
  const crumbs: BreadcrumbItem[] = [
    { name: t('catalog.breadcrumbs.home'), href: '/' },
    { name: t('brands.title'), href: publicBrandPath() },
    { name: brand.name },
  ];
  const base = webUrl();

  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-8 md:px-6 md:py-12">
      <Breadcrumbs label={t('catalog.breadcrumbs.label')} items={crumbs} />
      <h1 className="mt-4 text-h1" lang={brand.language}>
        {brand.name}
      </h1>
      <p className="mt-2 max-w-prose text-body-lg text-muted-foreground">
        {brand.description ?? t('brands.products', { brand: brand.name })}
      </p>
      <div className="mt-8">
        <ProductListing
          path={path}
          params={listing}
          result={result}
          region={region}
          hideBrandFilter
          categoryLabel={t('search.filters.category')}
        />
      </div>
      {base !== undefined && (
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
      )}
    </section>
  );
}
