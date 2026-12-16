import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { TestMessageForm } from '@/components/notifications/test-message-form';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { resolveLocale } from '@/i18n/server';
import { isAdmin } from '@/lib/admin/forms';
import { requireStaff } from '@/lib/admin/server';
import { sendTestMessage } from '@/lib/notifications/actions';
import { TEST_MESSAGE_PATH } from '@/lib/notifications/forms';

interface PageProps {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'admin.notifications.testMessage' });
  return { title: t('title') };
}

/** Administrators send the test template to a person, usually themselves, to check every channel end to end. */
export default async function TestMessagePage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const [claims, t] = await Promise.all([
    requireStaff(locale, TEST_MESSAGE_PATH),
    getTranslations('admin.notifications.testMessage'),
  ]);
  if (!isAdmin(claims.roles)) notFound();

  return (
    <>
      <div>
        <h2 className="text-h2">{t('title')}</h2>
        <p className="mt-1 max-w-prose text-body-sm text-muted-foreground">{t('intro')}</p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>{t('form.title')}</CardTitle>
          <CardDescription>{t('form.intro')}</CardDescription>
        </CardHeader>
        <CardContent>
          <TestMessageForm
            defaultUserId={claims.userId}
            action={sendTestMessage.bind(null, locale)}
          />
        </CardContent>
      </Card>
    </>
  );
}
