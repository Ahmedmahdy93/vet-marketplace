import { scrubSearchTerm } from '@vet/analytics-events';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { SearchPerformed, SearchResultClicks } from '@/components/analytics/search-events';
import { Breadcrumbs } from '@/components/storefront/breadcrumbs';
import { ProductListing } from '@/components/storefront/product-listing';
import { SearchBox } from '@/components/storefront/search-box';
import { getPathname } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { searchPath } from '@/lib/catalog/public';
import { currentRegion } from '@/lib/region/server';
import { apiQuery, parseListingParams } from '@/lib/search/params';
import { listingParams, searchProducts } from '@/lib/search/server';

interface PageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const [t, listing] = await Promise.all([
    getTranslations({ locale, namespace: 'search' }),
    searchParams.then(parseListingParams),
  ]);
  return {
    title: listing.q === undefined ? t('title') : t('resultsFor', { q: listing.q }),
    description: t('intro'),
    // Result pages are endless combinations of words and filters: not for search engines.
    robots: { index: false, follow: true },
  };
}

/** The words a buyer typed, with the filters, the offers in their governorate and the pages. */
export default async function SearchPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const path = searchPath();
  const listing = listingParams(locale, path, await searchParams);
  const region = await currentRegion(locale);
  const [result, t] = await Promise.all([
    searchProducts(locale, apiQuery(listing, { regionCode: region?.code })),
    getTranslations(),
  ]);
  // Analytics keep the words only as the scrub allows (no emails, phone numbers or long numbers).
  const term = listing.q === undefined ? undefined : scrubSearchTerm(listing.q);
  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-8 md:px-6 md:py-12">
      <Breadcrumbs
        label={t('catalog.breadcrumbs.label')}
        items={[{ name: t('catalog.breadcrumbs.home'), href: '/' }, { name: t('search.title') }]}
      />
      <h1 className="mt-4 text-h1">
        {listing.q === undefined ? t('search.title') : t('search.resultsFor', { q: listing.q })}
      </h1>
      <p className="mt-2 max-w-prose text-body-lg text-muted-foreground">{t('search.intro')}</p>
      <SearchBox
        action={getPathname({ href: path, locale })}
        q={listing.q}
        size="lg"
        className="mt-4 max-w-2xl"
      />
      {term !== undefined && (
        <SearchPerformed term={term} resultCount={result.total} page={listing.page} />
      )}
      <SearchResultClicks term={term ?? null}>
        <div className="mt-8">
          <ProductListing
            path={path}
            params={listing}
            result={result}
            region={region}
            categoryLabel={t('search.filters.category')}
          />
        </div>
      </SearchResultClicks>
    </section>
  );
}
