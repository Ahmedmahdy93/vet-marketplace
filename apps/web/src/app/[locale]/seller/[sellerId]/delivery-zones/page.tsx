import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { DeliveryZonesForm } from '@/components/sellers/delivery-zones-form';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { resolveLocale } from '@/i18n/server';
import { loadRegions } from '@/lib/region/server';
import { replaceMyDeliveryZones } from '@/lib/seller/actions';
import { canManage } from '@/lib/seller/forms';
import { loadMySeller } from '@/lib/seller/server';
import { zonesOf } from '@/lib/sellers/forms';

interface PageProps {
  params: Promise<{ locale: string; sellerId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'seller.zones' });
  return { title: t('title') };
}

export default async function SellerZonesPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const { sellerId } = await params;
  const [seller, regions, t] = await Promise.all([
    loadMySeller(locale, sellerId),
    loadRegions(locale),
    getTranslations('seller'),
  ]);
  const editable = canManage(seller);
  const description =
    seller.status === 'closed' ? t('closed') : editable ? t('zones.intro') : t('zones.readOnly');

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('zones.title')}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <DeliveryZonesForm
          regions={regions}
          zones={zonesOf(seller.deliveryZones)}
          version={seller.version}
          action={replaceMyDeliveryZones.bind(null, locale, seller.id)}
          readOnly={!editable}
        />
      </CardContent>
    </Card>
  );
}
