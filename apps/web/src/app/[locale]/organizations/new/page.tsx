import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { OrganizationForm } from '@/components/organizations/organization-form';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { resolveLocale } from '@/i18n/server';
import { requireClaims } from '@/lib/auth/server';
import { createOrganization } from '@/lib/organizations/actions';

interface PageProps {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'organizations.new' });
  return { title: t('title') };
}

export default async function NewOrganizationPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  await requireClaims(locale, '/organizations/new');
  const t = await getTranslations('organizations.new');

  return (
    <div className="mx-auto w-full max-w-md px-4 py-8 md:py-16">
      <Card>
        <CardHeader>
          <CardTitle>{t('title')}</CardTitle>
          <CardDescription>{t('intro')}</CardDescription>
        </CardHeader>
        <CardContent>
          <OrganizationForm mode="create" action={createOrganization.bind(null, locale)} />
        </CardContent>
      </Card>
    </div>
  );
}
