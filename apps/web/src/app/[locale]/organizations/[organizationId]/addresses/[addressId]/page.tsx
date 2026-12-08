import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionButton } from '@/components/forms/action-button';
import { AddressForm } from '@/components/organizations/address-form';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { resolveLocale } from '@/i18n/server';
import { deleteAddress, updateAddress } from '@/lib/organizations/actions';
import { loadAddresses, loadOrganization, loadRegions } from '@/lib/organizations/server';

interface PageProps {
  params: Promise<{ locale: string; organizationId: string; addressId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'organizations.addresses' });
  return { title: t('edit') };
}

export default async function EditAddressPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const { organizationId, addressId } = await params;
  const [organization, addresses, regions, t] = await Promise.all([
    loadOrganization(locale, organizationId),
    loadAddresses(locale, organizationId),
    loadRegions(locale),
    getTranslations('organizations.addresses'),
  ]);
  const address = addresses.find((candidate) => candidate.id === addressId);
  if (address === undefined) notFound();

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>{t('edit')}</CardTitle>
        </CardHeader>
        <CardContent>
          <AddressForm
            action={updateAddress.bind(null, locale, organization.id, address.id)}
            regions={regions}
            address={{
              label: address.label ?? '',
              contactName: address.contactName,
              phone: address.phone,
              regionCode: address.regionCode,
              city: address.city,
              addressLine: address.addressLine,
              isDefault: address.isDefault,
            }}
            canChooseDefault={!address.isDefault}
          />
        </CardContent>
      </Card>
      <Card className="border-destructive/40">
        <CardHeader>
          <CardTitle className="text-destructive">{t('delete')}</CardTitle>
          <CardDescription>{t('deleteIntro')}</CardDescription>
        </CardHeader>
        <CardContent>
          <ActionButton
            action={deleteAddress.bind(null, locale, organization.id, address.id)}
            variant="destructive"
            confirmMessage={t('deleteConfirm')}
          >
            {t('delete')}
          </ActionButton>
        </CardContent>
      </Card>
    </>
  );
}
