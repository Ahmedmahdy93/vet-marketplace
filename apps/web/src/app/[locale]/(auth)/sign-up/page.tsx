import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { SignUpForm } from '@/components/auth/sign-up-form';
import { SocialButtons } from '@/components/auth/social-buttons';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Link, redirect } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { signInWithProvider, signUp } from '@/lib/auth/actions';
import { currentClaims, currentNonce } from '@/lib/auth/server';
import { socialProviders } from '@/lib/auth/social';

interface PageProps {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'auth.signUp' });
  return { title: t('title') };
}

export default async function SignUpPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  if ((await currentClaims()) !== undefined) redirect({ href: '/account', locale });
  const [t, providers, nonce] = await Promise.all([
    getTranslations('auth'),
    socialProviders(),
    currentNonce(),
  ]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('signUp.title')}</CardTitle>
        <CardDescription>{t('signUp.intro')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <SignUpForm action={signUp.bind(null, locale)} />
        <SocialButtons
          locale={locale}
          providers={providers}
          nonce={nonce}
          action={signInWithProvider.bind(null, locale)}
        />
        <p className="text-center text-body-sm text-muted-foreground">
          {t('signUp.haveAccount')}{' '}
          <Link href="/sign-in" className="text-primary underline-offset-4 hover:underline">
            {t('signUp.signIn')}
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
