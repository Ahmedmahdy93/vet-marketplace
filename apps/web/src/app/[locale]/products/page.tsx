import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Breadcrumbs } from '@/components/storefront/breadcrumbs';
import { ProductListing } from '@/components/storefront/product-listing';
import { resolveLocale } from '@/i18n/server';
import { publicProductPath, staticAlternates } from '@/lib/catalog/public';
import { currentRegion } from '@/lib/region/server';
import { apiQuery } from '@/lib/search/params';
import { listingParams, searchProducts } from '@/lib/search/server';

interface PageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'catalog.products' });
  return {
    title: t('title'),
    description: t('intro'),
    alternates: staticAlternates(locale, publicProductPath()),
  };
}

/** Every published product, newest first, with the offers in the buyer's governorate and the filters. */
export default async function ProductsPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const path = publicProductPath();
  const listing = listingParams(locale, path, await searchParams);
  const region = await currentRegion(locale);
  const [result, t] = await Promise.all([
    searchProducts(locale, apiQuery(listing, { regionCode: region?.code })),
    getTranslations(),
  ]);
  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-8 md:px-6 md:py-12">
      <Breadcrumbs
        label={t('catalog.breadcrumbs.label')}
        items={[
          { name: t('catalog.breadcrumbs.home'), href: '/' },
          { name: t('catalog.products.title') },
        ]}
      />
      <h1 className="mt-4 text-h1">{t('catalog.products.title')}</h1>
      <p className="mt-2 max-w-prose text-body-lg text-muted-foreground">
        {t('catalog.products.intro')}
      </p>
      <div className="mt-8">
        <ProductListing
          path={path}
          params={listing}
          result={result}
          region={region}
          categoryLabel={t('search.filters.category')}
        />
      </div>
    </section>
  );
}
