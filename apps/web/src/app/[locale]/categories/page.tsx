import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Breadcrumbs } from '@/components/storefront/breadcrumbs';
import { CategoryGrid } from '@/components/storefront/category-grid';
import { resolveLocale } from '@/i18n/server';
import { publicCategoryPath, staticAlternates } from '@/lib/catalog/public';
import { loadCategoryTree } from '@/lib/catalog/public-server';

interface PageProps {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'catalog.categories' });
  return {
    title: t('title'),
    description: t('intro'),
    alternates: staticAlternates(locale, publicCategoryPath()),
  };
}

/** The catalog's front door: every category with its sub-categories. */
export default async function CategoriesPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const [categories, t] = await Promise.all([loadCategoryTree(locale), getTranslations('catalog')]);
  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-8 md:px-6 md:py-12">
      <Breadcrumbs
        label={t('breadcrumbs.label')}
        items={[{ name: t('breadcrumbs.home'), href: '/' }, { name: t('categories.title') }]}
      />
      <h1 className="mt-4 text-h1">{t('categories.title')}</h1>
      <p className="mt-2 max-w-prose text-body-lg text-muted-foreground">{t('categories.intro')}</p>
      <div className="mt-8">
        {categories.length === 0 ? (
          <p className="rounded-lg border border-dashed p-6 text-center text-body-sm text-muted-foreground">
            {t('categories.empty')}
          </p>
        ) : (
          <CategoryGrid categories={categories} />
        )}
      </div>
    </section>
  );
}
