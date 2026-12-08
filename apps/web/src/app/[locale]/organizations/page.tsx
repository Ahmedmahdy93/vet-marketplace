import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { VerificationBadge } from '@/components/organizations/verification-badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { orSignIn, signedInApi } from '@/lib/account/server';
import { unwrap } from '@/lib/api/problem';
import { organizationPath } from '@/lib/organizations/forms';

interface PageProps {
  params: Promise<{ locale: string }>;
}

const PATH = '/organizations';

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'organizations' });
  return { title: t('title') };
}

export default async function OrganizationsPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const api = await signedInApi(locale, PATH);
  const [{ organizations }, t] = await Promise.all([
    orSignIn(locale, PATH, unwrap(api.GET('/v1/organizations'))),
    getTranslations('organizations'),
  ]);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 md:px-6 md:py-12">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-h1">{t('title')}</h1>
          <p className="mt-2 max-w-prose text-body-sm text-muted-foreground">{t('intro')}</p>
        </div>
        <Link href="/organizations/new" className={buttonVariants()}>
          {t('create')}
        </Link>
      </div>
      {organizations.length === 0 ? (
        <p className="mt-8 rounded-lg border border-dashed p-6 text-center text-body-sm text-muted-foreground">
          {t('empty')}
        </p>
      ) : (
        <ul className="mt-8 grid gap-4 sm:grid-cols-2">
          {organizations.map((organization) => (
            <li key={organization.id}>
              <Link
                href={organizationPath(organization.id)}
                className="block h-full rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Card className="h-full transition-colors hover:bg-accent/40">
                  <CardHeader>
                    <CardTitle>{organization.name}</CardTitle>
                    <CardDescription>
                      {t(`buyerTypes.${organization.buyerType}`)} ·{' '}
                      {t(`roles.${organization.role}`)}
                    </CardDescription>
                    <div className="mt-1">
                      <VerificationBadge status={organization.verificationStatus} />
                    </div>
                  </CardHeader>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-8 text-body-sm">
        <Link href="/join" className="text-primary underline-offset-4 hover:underline">
          {t('join')}
        </Link>
      </p>
    </div>
  );
}
