import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { SellerForm } from '@/components/sellers/seller-form';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { resolveLocale } from '@/i18n/server';
import { requireClaims } from '@/lib/auth/server';
import { loadRegions } from '@/lib/region/server';
import { applyAsSeller } from '@/lib/seller/actions';
import { SELLER_APPLY_PATH } from '@/lib/seller/forms';

interface PageProps {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'seller.apply' });
  return { title: t('title') };
}

/** The application to sell: the same profile staff see, and the person becomes the store's owner. */
export default async function SellerApplyPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  await requireClaims(locale, SELLER_APPLY_PATH);
  const [regions, t] = await Promise.all([loadRegions(locale), getTranslations('seller.apply')]);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 md:px-6 md:py-12">
      <Card>
        <CardHeader>
          <CardTitle>{t('title')}</CardTitle>
          <CardDescription>{t('intro')}</CardDescription>
        </CardHeader>
        <CardContent>
          <SellerForm
            audience="owner"
            regions={regions}
            action={applyAsSeller.bind(null, locale)}
          />
        </CardContent>
      </Card>
    </div>
  );
}
