import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ProfileForm } from '@/components/account/profile-form';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { resolveLocale } from '@/i18n/server';
import { updateProfile } from '@/lib/account/actions';
import { orSignIn, signedInApi } from '@/lib/account/server';
import { unwrap } from '@/lib/api/problem';

interface PageProps {
  params: Promise<{ locale: string }>;
}

const PATH = '/account';

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'account.nav' });
  return { title: t('profile') };
}

export default async function ProfilePage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const api = await signedInApi(locale, PATH);
  const [profile, t] = await Promise.all([
    orSignIn(locale, PATH, unwrap(api.GET('/v1/me'))),
    getTranslations('account'),
  ]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('profile.title')}</CardTitle>
        <CardDescription>{t('profile.intro')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <dl className="grid gap-4 sm:grid-cols-2">
          <div>
            <dt className="text-caption text-muted-foreground">{t('profile.email')}</dt>
            <dd dir="ltr" className="text-body text-start">
              {profile.email ?? t('none')}
            </dd>
          </div>
          <div>
            <dt className="text-caption text-muted-foreground">{t('profile.phone')}</dt>
            <dd dir="ltr" className="text-body text-start">
              {profile.phone ?? t('none')}
            </dd>
          </div>
        </dl>
        <ProfileForm
          action={updateProfile.bind(null, locale)}
          profile={{ name: profile.name ?? '', preferredLanguage: profile.preferredLanguage }}
        />
      </CardContent>
    </Card>
  );
}
