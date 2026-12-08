import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { ProductForm } from '@/components/catalog/product-form';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { resolveLocale } from '@/i18n/server';
import { isAdmin } from '@/lib/admin/forms';
import { requireStaff } from '@/lib/admin/server';
import { saveProduct } from '@/lib/catalog/actions';
import { languageOrder, productsPath } from '@/lib/catalog/forms';
import { productFormOptions } from '@/lib/catalog/view';
import { loadLanguages, loadProductOptions } from '@/lib/catalog/server';
import { orderedLanguages } from '@/lib/catalog/options';

interface PageProps {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'admin.catalog.products' });
  return { title: t('new') };
}

/** Administrators only: a new product starts as a draft. */
export default async function NewProductPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const claims = await requireStaff(locale, productsPath('/new'));
  if (!isAdmin(claims.roles)) notFound();
  const [languages, options, t] = await Promise.all([
    loadLanguages(locale),
    loadProductOptions(locale),
    getTranslations('admin.catalog.products'),
  ]);
  const order = languageOrder(locale, languages);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('new')}</CardTitle>
        <CardDescription>{t('newIntro')}</CardDescription>
      </CardHeader>
      <CardContent>
        <ProductForm
          languages={orderedLanguages(languages, order)}
          options={productFormOptions(options, locale, order)}
          action={saveProduct.bind(null, locale, null)}
        />
      </CardContent>
    </Card>
  );
}
