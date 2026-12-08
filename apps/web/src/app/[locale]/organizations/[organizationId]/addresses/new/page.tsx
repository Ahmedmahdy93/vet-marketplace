import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AddressForm } from '@/components/organizations/address-form';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { resolveLocale } from '@/i18n/server';
import { createAddress } from '@/lib/organizations/actions';
import { loadAddresses, loadOrganization, loadRegions } from '@/lib/organizations/server';

interface PageProps {
  params: Promise<{ locale: string; organizationId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'organizations.addresses' });
  return { title: t('new') };
}

export default async function NewAddressPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const { organizationId } = await params;
  const [organization, addresses, regions, t] = await Promise.all([
    loadOrganization(locale, organizationId),
    loadAddresses(locale, organizationId),
    loadRegions(locale),
    getTranslations('organizations.addresses'),
  ]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('new')}</CardTitle>
      </CardHeader>
      <CardContent>
        <AddressForm
          action={createAddress.bind(null, locale, organization.id)}
          regions={regions}
          canChooseDefault={addresses.length > 0}
        />
      </CardContent>
    </Card>
  );
}
