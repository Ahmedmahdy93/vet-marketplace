import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Breadcrumbs, type BreadcrumbItem } from '@/components/storefront/breadcrumbs';
import { CategoryChips } from '@/components/storefront/category-grid';
import { ProductListing } from '@/components/storefront/product-listing';
import { permanentRedirect } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import {
  alternatesFor,
  breadcrumbJsonLd,
  jsonLdScript,
  localizedUrlPath,
  metaDescription,
  publicCategoryPath,
  slugParam,
} from '@/lib/catalog/public';
import { loadCategory } from '@/lib/catalog/public-server';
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
  const category = await loadCategory(locale, slug);
  if (category.slug !== slug) return {}; // the page redirects to the current address
  const description = metaDescription(category.description);
  return {
    title: category.name,
    ...(description !== undefined && { description }),
    alternates: alternatesFor(locale, category.slugs, publicCategoryPath),
  };
}

/**
 * One category and its published products (sub-categories included), with the offers in the
 * buyer's governorate and the filters. An old address (a renamed slug) redirects for good to
 * the current one, so links and search results keep working.
 */
export default async function CategoryPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const slug = slugParam((await params).slug);
  const category = await loadCategory(locale, slug);
  if (category.slug !== slug) {
    permanentRedirect({ href: publicCategoryPath(category.slug), locale });
  }
  const path = publicCategoryPath(category.slug);
  const listing = listingParams(locale, path, await searchParams);
  const region = await currentRegion(locale);
  const [result, t] = await Promise.all([
    searchProducts(
      locale,
      apiQuery(listing, { categoryId: category.id, regionCode: region?.code }),
    ),
    getTranslations(),
  ]);
  const crumbs: BreadcrumbItem[] = [
    { name: t('catalog.breadcrumbs.home'), href: '/' },
    { name: t('catalog.categories.title'), href: publicCategoryPath() },
    ...(category.parent === null
      ? []
      : [{ name: category.parent.name, href: publicCategoryPath(category.parent.slug) }]),
    { name: category.name },
  ];
  const base = webUrl();

  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-8 md:px-6 md:py-12">
      <Breadcrumbs label={t('catalog.breadcrumbs.label')} items={crumbs} />
      <h1 className="mt-4 text-h1" lang={category.language}>
        {category.name}
      </h1>
      {category.description !== null && (
        <p className="mt-2 max-w-prose text-body-lg text-muted-foreground">
          {category.description}
        </p>
      )}
      {category.children.length > 0 && (
        <div className="mt-6">
          <CategoryChips
            categories={category.children}
            label={t('catalog.categories.subcategories')}
          />
        </div>
      )}
      <div className="mt-8">
        <ProductListing
          path={path}
          params={listing}
          result={result}
          region={region}
          categoryLabel={t('search.filters.subcategory')}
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
