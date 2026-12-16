import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { AdminNav } from '@/components/admin/admin-nav';
import { resolveLocale } from '@/i18n/server';
import { adminPath, isAdmin } from '@/lib/admin/forms';
import { requireStaff } from '@/lib/admin/server';

interface AdminLayoutProps {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}

/** The staff area. Pages check the role again through their loaders; this guard covers the chrome. */
export default async function AdminLayout({ children, params }: AdminLayoutProps) {
  const locale = await resolveLocale(params);
  const [claims, t] = await Promise.all([
    requireStaff(locale, adminPath()),
    getTranslations('admin'),
  ]);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 md:px-6 md:py-12 print:max-w-none print:p-0">
      <div className="print:hidden">
        <p className="text-label text-primary">
          {t(isAdmin(claims.roles) ? 'roles.admin' : 'roles.ops')}
        </p>
        <h1 className="mt-1 text-h1">{t('title')}</h1>
        <AdminNav />
      </div>
      <div className="mt-6 space-y-6 print:mt-0">{children}</div>
    </div>
  );
}
