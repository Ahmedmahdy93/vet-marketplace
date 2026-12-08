import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { buttonVariants } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { adminPath } from '@/lib/admin/forms';
import { loadPendingVerifications } from '@/lib/admin/server';

interface PageProps {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'admin.verifications' });
  return { title: t('title') };
}

export default async function VerificationsPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const [organizations, t, tOrganizations, format] = await Promise.all([
    loadPendingVerifications(locale),
    getTranslations('admin.verifications'),
    getTranslations('organizations'),
    getFormatter(),
  ]);

  return (
    <>
      <div>
        <h2 className="text-h2">{t('title')}</h2>
        <p className="mt-1 text-body-sm text-muted-foreground">{t('intro')}</p>
      </div>
      {organizations.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-body-sm text-muted-foreground">
          {t('empty')}
        </p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {organizations.map((organization) => (
            <li key={organization.id}>
              <Card className="flex h-full flex-col">
                <CardHeader>
                  <CardTitle>{organization.name}</CardTitle>
                  <CardDescription>
                    {tOrganizations(`buyerTypes.${organization.buyerType}`)}
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex-1 space-y-1 text-body-sm">
                  <p>
                    {t('submitted', {
                      date: format.dateTime(new Date(organization.submittedAt), 'long'),
                    })}
                  </p>
                  <p>
                    {t('documents', {
                      count: organization.documentCount,
                      n: format.number(organization.documentCount, 'integer'),
                    })}
                  </p>
                  <p dir="ltr" className="text-start">
                    {organization.taxNumber ?? tOrganizations('fields.taxNumberNone')}
                  </p>
                </CardContent>
                <CardFooter>
                  <Link
                    href={adminPath(`/verifications/${organization.id}`)}
                    className={buttonVariants({ size: 'sm' })}
                  >
                    {t('review')}
                  </Link>
                </CardFooter>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
