import { Ban } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { OrganizationNav } from '@/components/organizations/organization-nav';
import { VerificationBadge } from '@/components/organizations/verification-badge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { resolveLocale } from '@/i18n/server';
import { loadOrganization } from '@/lib/organizations/server';

interface OrganizationLayoutProps {
  children: ReactNode;
  params: Promise<{ locale: string; organizationId: string }>;
}

export default async function OrganizationLayout({ children, params }: OrganizationLayoutProps) {
  const locale = await resolveLocale(params);
  const { organizationId } = await params;
  const [organization, t] = await Promise.all([
    loadOrganization(locale, organizationId),
    getTranslations('organizations'),
  ]);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 md:px-6 md:py-12 print:max-w-none print:p-0">
      <div className="print:hidden">
        <p className="text-label text-primary">{t(`buyerTypes.${organization.buyerType}`)}</p>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <h1 className="text-h1">{organization.name}</h1>
          <VerificationBadge status={organization.verificationStatus} />
        </div>
        {organization.status === 'blocked' && (
          <Alert variant="destructive" icon={<Ban />} className="mt-4">
            <AlertTitle>{t('blocked.title')}</AlertTitle>
            <AlertDescription>
              {organization.blockedReason !== null && (
                <p>
                  {t('blocked.reason')}{' '}
                  <bdi className="whitespace-pre-line">{organization.blockedReason}</bdi>
                </p>
              )}
              <p>{t('blocked.text')}</p>
            </AlertDescription>
          </Alert>
        )}
        <OrganizationNav
          organizationId={organization.id}
          verifiable={organization.buyerType !== 'consumer'}
        />
      </div>
      <div className="mt-6 space-y-6 print:mt-0">{children}</div>
    </div>
  );
}
