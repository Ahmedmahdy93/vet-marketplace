import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ProductRequestForm } from '@/components/seller/product-request-form';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { requestImageUpload } from '@/lib/catalog/actions';
import { loadCategoryTree } from '@/lib/catalog/public-server';
import { submitMyProductRequest } from '@/lib/seller/actions';
import { categoryChoices, myRequestsPath } from '@/lib/seller/forms';
import { loadMySeller } from '@/lib/seller/server';

interface PageProps {
  params: Promise<{ locale: string; sellerId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'seller.requests' });
  return { title: t('new') };
}

/** Asks staff for a product the catalog lacks: the name as printed, what is known, photos of the pack. */
export default async function NewMyRequestPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const { sellerId } = await params;
  const [seller, tree, t] = await Promise.all([
    loadMySeller(locale, sellerId),
    loadCategoryTree(locale),
    getTranslations('seller.requests'),
  ]);

  return (
    <>
      <div>
        <Link href={myRequestsPath(seller.id)} className="text-label text-primary hover:underline">
          {t('title')}
        </Link>
        <h2 className="text-h2">{t('new')}</h2>
        <p className="mt-1 max-w-prose text-body-sm text-muted-foreground">{t('newIntro')}</p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>{t('form.title')}</CardTitle>
          <CardDescription>{t('form.intro')}</CardDescription>
        </CardHeader>
        <CardContent>
          <ProductRequestForm
            categories={categoryChoices(tree)}
            requestUpload={requestImageUpload.bind(null, locale)}
            action={submitMyProductRequest.bind(null, locale, seller.id)}
          />
        </CardContent>
      </Card>
    </>
  );
}
