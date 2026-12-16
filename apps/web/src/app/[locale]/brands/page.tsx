import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Breadcrumbs } from '@/components/storefront/breadcrumbs';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { publicBrandPath, staticAlternates } from '@/lib/catalog/public';
import { loadBrands } from '@/lib/catalog/public-server';

interface PageProps {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'brands' });
  return {
    title: t('title'),
    description: t('intro'),
    alternates: staticAlternates(locale, publicBrandPath()),
  };
}

/** Every brand in the catalog, sorted by name in the page's language. */
export default async function BrandsPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const [brands, t] = await Promise.all([loadBrands(locale), getTranslations()]);
  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-8 md:px-6 md:py-12">
      <Breadcrumbs
        label={t('catalog.breadcrumbs.label')}
        items={[{ name: t('catalog.breadcrumbs.home'), href: '/' }, { name: t('brands.title') }]}
      />
      <h1 className="mt-4 text-h1">{t('brands.title')}</h1>
      <p className="mt-2 max-w-prose text-body-lg text-muted-foreground">{t('brands.intro')}</p>
      <div className="mt-8">
        {brands.length === 0 ? (
          <p className="rounded-lg border border-dashed p-6 text-center text-body-sm text-muted-foreground">
            {t('brands.empty')}
          </p>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {brands.map((brand) => (
              <li key={brand.id}>
                <Link
                  href={publicBrandPath(brand.slug)}
                  lang={brand.language}
                  className="flex min-h-14 items-center rounded-xl border bg-card px-4 py-3 text-title transition-colors hover:border-primary hover:underline"
                >
                  {brand.name}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
