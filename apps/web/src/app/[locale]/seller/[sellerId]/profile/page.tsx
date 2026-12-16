import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { SellerForm } from '@/components/sellers/seller-form';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { resolveLocale } from '@/i18n/server';
import { loadRegions } from '@/lib/region/server';
import { updateMySeller } from '@/lib/seller/actions';
import { canManage } from '@/lib/seller/forms';
import { loadMySeller } from '@/lib/seller/server';
import { sellerValuesOf } from '@/lib/sellers/forms';

interface PageProps {
  params: Promise<{ locale: string; sellerId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'seller.profile' });
  return { title: t('title') };
}

export default async function SellerProfilePage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const { sellerId } = await params;
  const [seller, regions, t] = await Promise.all([
    loadMySeller(locale, sellerId),
    loadRegions(locale),
    getTranslations('seller'),
  ]);
  const editable = canManage(seller);
  const description =
    seller.status === 'closed'
      ? t('closed')
      : editable
        ? t('profile.intro')
        : t('profile.readOnly');

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('profile.title')}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <SellerForm
          audience="owner"
          regions={regions}
          seller={{ ...sellerValuesOf(seller), version: seller.version }}
          action={updateMySeller.bind(null, locale, seller.id)}
          readOnly={!editable}
        />
      </CardContent>
    </Card>
  );
}
