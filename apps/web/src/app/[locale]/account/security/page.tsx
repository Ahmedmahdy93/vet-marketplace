import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ChangePasswordForm } from '@/components/account/change-password-form';
import { SubmitButton } from '@/components/forms/submit-button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { resolveLocale } from '@/i18n/server';
import { changePassword } from '@/lib/account/actions';
import { signOutEverywhere } from '@/lib/auth/actions';
import { requireClaims } from '@/lib/auth/server';

interface PageProps {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'account.nav' });
  return { title: t('security') };
}

export default async function SecurityPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  await requireClaims(locale, '/account/security');
  const t = await getTranslations('account.security');

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>{t('password.title')}</CardTitle>
          <CardDescription>{t('password.intro')}</CardDescription>
        </CardHeader>
        <CardContent>
          <ChangePasswordForm action={changePassword.bind(null, locale)} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t('sessions.title')}</CardTitle>
          <CardDescription>{t('sessions.intro')}</CardDescription>
        </CardHeader>
        <CardContent>
          <form action={signOutEverywhere.bind(null, locale)}>
            <SubmitButton variant="outline">{t('sessions.submit')}</SubmitButton>
          </form>
        </CardContent>
      </Card>
    </>
  );
}
