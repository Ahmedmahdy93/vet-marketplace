import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { AccountNav } from '@/components/account/account-nav';
import { resolveLocale } from '@/i18n/server';

interface AccountLayoutProps {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}

export default async function AccountLayout({ children, params }: AccountLayoutProps) {
  await resolveLocale(params);
  const t = await getTranslations('account');
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 md:px-6 md:py-12">
      <h1 className="text-h1">{t('title')}</h1>
      <AccountNav />
      <div className="mt-6 space-y-6">{children}</div>
    </div>
  );
}
