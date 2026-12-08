import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Breadcrumbs } from '@/components/storefront/breadcrumbs';
import { ProductGrid } from '@/components/storefront/product-grid';
import { resolveLocale } from '@/i18n/server';
import { cursorParam, publicProductPath, staticAlternates, withCursor } from '@/lib/catalog/public';
import { loadPublicProducts } from '@/lib/catalog/public-server';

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

/** Every published product, newest first, a page at a time. */
export default async function ProductsPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const cursor = cursorParam(await searchParams);
  const [{ products, nextCursor }, t] = await Promise.all([
    loadPublicProducts(locale, cursor === undefined ? {} : { cursor }),
    getTranslations('catalog'),
  ]);
  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-8 md:px-6 md:py-12">
      <Breadcrumbs
        label={t('breadcrumbs.label')}
        items={[{ name: t('breadcrumbs.home'), href: '/' }, { name: t('products.title') }]}
      />
      <h1 className="mt-4 text-h1">{t('products.title')}</h1>
      <p className="mt-2 max-w-prose text-body-lg text-muted-foreground">{t('products.intro')}</p>
      <div className="mt-8">
        <ProductGrid
          products={products}
          nextHref={nextCursor === null ? undefined : withCursor(publicProductPath(), nextCursor)}
        />
      </div>
    </section>
  );
}
