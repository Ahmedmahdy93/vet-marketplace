import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { PasswordResetFlow } from '@/components/auth/password-reset-flow';
import { Card, CardContent } from '@/components/ui/card';
import { resolveLocale } from '@/i18n/server';
import { confirmPasswordReset, requestPasswordReset } from '@/lib/auth/actions';

interface PageProps {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'auth.reset' });
  return { title: t('title') };
}

export default async function PasswordResetPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  return (
    <Card>
      <CardContent className="pt-4">
        <PasswordResetFlow
          requestAction={requestPasswordReset.bind(null, locale)}
          confirmAction={confirmPasswordReset.bind(null, locale)}
        />
      </CardContent>
    </Card>
  );
}
