import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { SignInForm } from '@/components/auth/sign-in-form';
import { SocialButtons } from '@/components/auth/social-buttons';
import { FormSuccess } from '@/components/forms/form-messages';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Link, redirect } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { signIn, signInWithProvider } from '@/lib/auth/actions';
import { safeNextPath } from '@/lib/auth/next-path';
import { currentClaims, currentNonce } from '@/lib/auth/server';
import { socialProviders } from '@/lib/auth/social';

interface PageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'auth.signIn' });
  return { title: t('title') };
}

export default async function SignInPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const query = await searchParams;
  const next = safeNextPath(query.next);
  if ((await currentClaims()) !== undefined) redirect({ href: next, locale });
  const [t, providers, nonce] = await Promise.all([
    getTranslations('auth'),
    socialProviders(),
    currentNonce(),
  ]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('signIn.title')}</CardTitle>
        <CardDescription>{t('signIn.intro')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {query.reset === 'done' && <FormSuccess>{t('reset.done')}</FormSuccess>}
        <SignInForm action={signIn.bind(null, locale)} next={next} />
        <SocialButtons
          locale={locale}
          providers={providers}
          nonce={nonce}
          action={signInWithProvider.bind(null, locale)}
        />
        <p className="text-center text-body-sm text-muted-foreground">
          {t('signIn.noAccount')}{' '}
          <Link href="/sign-up" className="text-primary underline-offset-4 hover:underline">
            {t('signIn.signUp')}
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
