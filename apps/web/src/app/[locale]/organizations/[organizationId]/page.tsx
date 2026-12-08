import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { DetailItem } from '@/components/detail-item';
import { OrganizationForm } from '@/components/organizations/organization-form';
import { VerificationBadge } from '@/components/organizations/verification-badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { resolveLocale } from '@/i18n/server';
import { updateOrganization } from '@/lib/organizations/actions';
import { loadOrganization } from '@/lib/organizations/server';

interface PageProps {
  params: Promise<{ locale: string; organizationId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const { organizationId } = await params;
  const organization = await loadOrganization(locale, organizationId);
  return { title: organization.name };
}

export default async function OrganizationPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const { organizationId } = await params;
  const [organization, t, format] = await Promise.all([
    loadOrganization(locale, organizationId),
    getTranslations('organizations'),
    getFormatter(),
  ]);

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>{t('overview.title')}</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2">
            <DetailItem label={t('fields.buyerType')}>
              {t(`buyerTypes.${organization.buyerType}`)}
            </DetailItem>
            <DetailItem label={t('fields.taxNumber')} ltr>
              {organization.taxNumber ?? t('fields.taxNumberNone')}
            </DetailItem>
            <DetailItem label={t('overview.status')}>
              <VerificationBadge status={organization.verificationStatus} />
            </DetailItem>
            <DetailItem label={t('overview.yourRole')}>
              {t(`roles.${organization.role}`)}
            </DetailItem>
            <DetailItem label={t('overview.createdAt')}>
              {format.dateTime(new Date(organization.createdAt), 'short')}
            </DetailItem>
          </dl>
        </CardContent>
      </Card>
      {organization.role === 'owner' ? (
        <Card>
          <CardHeader>
            <CardTitle>{t('overview.edit')}</CardTitle>
          </CardHeader>
          <CardContent>
            <OrganizationForm
              mode="edit"
              action={updateOrganization.bind(null, locale, organization.id)}
              organization={{
                name: organization.name,
                buyerType: organization.buyerType,
                taxNumber: organization.taxNumber ?? '',
                version: organization.version,
              }}
            />
          </CardContent>
        </Card>
      ) : (
        <p className="text-body-sm text-muted-foreground">{t('overview.readOnly')}</p>
      )}
    </>
  );
}
