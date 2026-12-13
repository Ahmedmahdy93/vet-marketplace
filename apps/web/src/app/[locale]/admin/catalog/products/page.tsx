import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { ProductCompletenessBadge } from '@/components/catalog/completeness-badge';
import { ExportFailed } from '@/components/catalog/export-failed';
import { ExportLink } from '@/components/catalog/export-link';
import { ProductFilterForm } from '@/components/catalog/product-filter-form';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { isAdmin } from '@/lib/admin/forms';
import { requireStaff } from '@/lib/admin/server';
import { exportPath, productExportQuery } from '@/lib/catalog/csv';
import {
  languageOrder,
  pickText,
  productFilterFrom,
  productsHref,
  productsPath,
} from '@/lib/catalog/forms';
import { categoryOptions, idOptions, namesById } from '@/lib/catalog/options';
import { loadLanguages, loadProducts, loadTerms } from '@/lib/catalog/server';

interface PageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'admin.catalog.products' });
  return { title: t('title') };
}

export default async function ProductsPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const query = await searchParams;
  const filter = productFilterFrom(query);
  const [claims, { products, nextCursor }, languages, categories, brands, t, format] =
    await Promise.all([
      requireStaff(locale, productsPath()),
      loadProducts(locale, filter),
      loadLanguages(locale),
      loadTerms(locale, 'categories'),
      loadTerms(locale, 'brands'),
      getTranslations('admin.catalog.products'),
      getFormatter(),
    ]);
  const order = languageOrder(locale, languages);
  const categoryNames = namesById(categories, order);
  const brandNames = namesById(brands, order);

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-h2">{t('title')}</h2>
          <p className="mt-1 text-body-sm text-muted-foreground">{t('intro')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <ExportLink href={exportPath('products', productExportQuery(filter))} />
          {isAdmin(claims.roles) && (
            <Link href={productsPath('/new')} className={buttonVariants()}>
              {t('new')}
            </Link>
          )}
        </div>
      </div>
      <ExportFailed status={query.export} />
      <ProductFilterForm
        filter={filter}
        languages={languages}
        categories={categoryOptions(categories, order)}
        brands={idOptions(brands, locale, order)}
      />
      {products.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-body-sm text-muted-foreground">
          {t('empty')}
        </p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {products.map((product) => {
            const picked = pickText(product.translations, order);
            return (
              <li
                key={product.id}
                className="flex flex-wrap items-center justify-between gap-3 p-4"
              >
                <div className="min-w-0 space-y-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <Link
                      href={productsPath(`/${product.id}`)}
                      lang={picked?.language}
                      className="text-title hover:underline"
                    >
                      {picked?.text.name ?? t('untitled')}
                    </Link>
                    <ProductCompletenessBadge product={product} />
                  </p>
                  <p className="text-body-sm text-muted-foreground">
                    {categoryNames.get(product.categoryId) ?? t('noCategory')} ·{' '}
                    {product.brandId === null
                      ? t('noBrand')
                      : (brandNames.get(product.brandId) ?? t('noBrand'))}{' '}
                    ·{' '}
                    <span dir="ltr" className="text-code">
                      {product.barcode ?? t('noBarcode')}
                    </span>
                  </p>
                  <p className="text-caption text-muted-foreground">
                    {t('updated', {
                      date: format.dateTime(new Date(product.updatedAt), 'short'),
                    })}
                  </p>
                </div>
                <Link
                  href={productsPath(`/${product.id}`)}
                  className={buttonVariants({ variant: 'outline', size: 'sm' })}
                >
                  {t('edit')}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {nextCursor !== null && (
        <p>
          <Link
            href={productsHref(filter, nextCursor)}
            className={buttonVariants({ variant: 'outline' })}
          >
            {t('more')}
          </Link>
        </p>
      )}
    </>
  );
}
