import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ConsentForm } from '@/components/account/consent-form';
import { EraseAccountForm } from '@/components/account/erase-account-form';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { resolveLocale } from '@/i18n/server';
import { eraseAccount, updateConsent } from '@/lib/account/actions';
import { orSignIn, signedInApi } from '@/lib/account/server';
import { unwrap } from '@/lib/api/problem';

interface PageProps {
  params: Promise<{ locale: string }>;
}

const PATH = '/account/privacy';

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'account.nav' });
  return { title: t('privacy') };
}

export default async function PrivacyPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const api = await signedInApi(locale, PATH);
  const [{ consents }, t] = await Promise.all([
    orSignIn(locale, PATH, unwrap(api.GET('/v1/me/consents'))),
    getTranslations('account.privacy'),
  ]);
  // Analytics is the only purpose there is so far.
  const analytics = consents.some((consent) => consent.granted);

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>{t('analytics.title')}</CardTitle>
          <CardDescription>{t('analytics.text')}</CardDescription>
        </CardHeader>
        <CardContent>
          <ConsentForm action={updateConsent.bind(null, locale)} analytics={analytics} />
        </CardContent>
      </Card>
      <Card className="border-destructive/40">
        <CardHeader>
          <CardTitle className="text-destructive">{t('erasure.title')}</CardTitle>
          <CardDescription>{t('erasure.text')}</CardDescription>
        </CardHeader>
        <CardContent>
          <EraseAccountForm action={eraseAccount.bind(null, locale)} />
        </CardContent>
      </Card>
    </>
  );
}
