import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ActionButton } from '@/components/forms/action-button';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { setDefaultAddress } from '@/lib/organizations/actions';
import { organizationPath } from '@/lib/organizations/forms';
import { loadAddresses, loadOrganization, loadRegions } from '@/lib/organizations/server';

interface PageProps {
  params: Promise<{ locale: string; organizationId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'organizations.addresses' });
  return { title: t('title') };
}

export default async function AddressesPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const { organizationId } = await params;
  const [organization, addresses, regions, t] = await Promise.all([
    loadOrganization(locale, organizationId),
    loadAddresses(locale, organizationId),
    loadRegions(locale),
    getTranslations('organizations.addresses'),
  ]);
  const regionName = new Map(regions.map((region) => [region.code, region.name]));

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-h2">{t('title')}</h2>
          <p className="mt-1 text-body-sm text-muted-foreground">{t('intro')}</p>
        </div>
        <Link
          href={organizationPath(organization.id, '/addresses/new')}
          className={buttonVariants({ size: 'sm' })}
        >
          {t('add')}
        </Link>
      </div>
      {addresses.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-body-sm text-muted-foreground">
          {t('empty')}
        </p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {addresses.map((address) => (
            <li key={address.id}>
              <Card className="flex h-full flex-col">
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <CardTitle>{address.label ?? t('unlabelled')}</CardTitle>
                    {address.isDefault && <Badge variant="success">{t('default')}</Badge>}
                  </div>
                </CardHeader>
                <CardContent className="flex-1 space-y-1 text-body-sm">
                  <p>{address.contactName}</p>
                  <p dir="ltr" className="text-start">
                    {address.phone}
                  </p>
                  <p>{address.addressLine}</p>
                  <p>
                    {t('cityRegion', {
                      city: address.city,
                      region: regionName.get(address.regionCode) ?? address.regionCode,
                    })}
                  </p>
                </CardContent>
                <CardFooter className="flex-wrap gap-2">
                  <Link
                    href={organizationPath(organization.id, `/addresses/${address.id}`)}
                    className={buttonVariants({ variant: 'outline', size: 'sm' })}
                  >
                    {t('edit')}
                  </Link>
                  {!address.isDefault && (
                    <ActionButton
                      action={setDefaultAddress.bind(null, locale, organization.id, address.id)}
                      variant="ghost"
                      size="sm"
                    >
                      {t('setDefault')}
                    </ActionButton>
                  )}
                </CardFooter>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
