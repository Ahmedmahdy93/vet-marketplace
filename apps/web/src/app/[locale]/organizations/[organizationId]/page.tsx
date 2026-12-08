import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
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

function Item({ label, children, ltr }: { label: string; children: ReactNode; ltr?: boolean }) {
  return (
    <div>
      <dt className="text-caption text-muted-foreground">{label}</dt>
      <dd dir={ltr === true ? 'ltr' : undefined} className="text-body text-start">
        {children}
      </dd>
    </div>
  );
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
            <Item label={t('fields.buyerType')}>{t(`buyerTypes.${organization.buyerType}`)}</Item>
            <Item label={t('fields.taxNumber')} ltr>
              {organization.taxNumber ?? t('fields.taxNumberNone')}
            </Item>
            <Item label={t('overview.status')}>
              <VerificationBadge status={organization.verificationStatus} />
            </Item>
            <Item label={t('overview.yourRole')}>{t(`roles.${organization.role}`)}</Item>
            <Item label={t('overview.createdAt')}>
              {format.dateTime(new Date(organization.createdAt), 'short')}
            </Item>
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
