import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { JoinForm } from '@/components/organizations/join-form';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { resolveLocale } from '@/i18n/server';
import { requireClaims } from '@/lib/auth/server';
import { acceptInvite } from '@/lib/organizations/actions';

interface PageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'organizations.joinPage' });
  return { title: t('title') };
}

export default async function JoinPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const query = await searchParams;
  const code = typeof query.code === 'string' ? query.code : undefined;
  await requireClaims(
    locale,
    code === undefined ? '/join' : `/join?code=${encodeURIComponent(code)}`,
  );
  const t = await getTranslations('organizations.joinPage');

  return (
    <div className="mx-auto w-full max-w-md px-4 py-8 md:py-16">
      <Card>
        <CardHeader>
          <CardTitle>{t('title')}</CardTitle>
          <CardDescription>{t('intro')}</CardDescription>
        </CardHeader>
        <CardContent>
          <JoinForm action={acceptInvite.bind(null, locale)} initialCode={code} />
        </CardContent>
      </Card>
    </div>
  );
}
