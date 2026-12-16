import { useFormatter, useTranslations } from 'next-intl';
import { ProductFilters } from '@/components/storefront/product-filters';
import { ProductGrid } from '@/components/storefront/product-grid';
import { Pagination } from '@/components/storefront/pagination';
import type { Region } from '@/lib/region/server';
import { type ListingParams, PAGE_SIZE, type SearchResult } from '@/lib/search/params';

interface ProductListingProps {
  /** The page's path without the locale prefix, for the filter form and the page links. */
  path: string;
  params: ListingParams;
  result: SearchResult;
  /** The buyer's governorate, when chosen: the offers shown are the ones that deliver there. */
  region: Region | undefined;
  hideBrandFilter?: boolean;
  categoryLabel: string;
}

/** A page of products from the search API with its count, filters, cards and page links. */
export function ProductListing({
  path,
  params,
  result,
  region,
  hideBrandFilter = false,
  categoryLabel,
}: ProductListingProps) {
  const t = useTranslations('search');
  const format = useFormatter();
  return (
    <div>
      <p role="status" className="text-body text-muted-foreground">
        {t('count', { count: result.total, n: format.number(result.total, 'integer') })}
        {' · '}
        {region === undefined ? t('scope.all') : t('scope.region', { region: region.name })}
      </p>
      <div className="mt-4">
        <ProductFilters
          path={path}
          params={params}
          facets={result.facets}
          hideBrand={hideBrandFilter}
          categoryLabel={categoryLabel}
        />
      </div>
      <div className="mt-6">
        {result.products.length === 0 ? (
          <p className="rounded-lg border border-dashed p-6 text-center text-body-sm text-muted-foreground">
            {t('empty')}
          </p>
        ) : (
          <ProductGrid
            products={result.products}
            region={region?.name}
            firstPosition={(params.page - 1) * PAGE_SIZE + 1}
          />
        )}
      </div>
      <Pagination path={path} params={params} pageCount={result.pageCount} />
    </div>
  );
}
