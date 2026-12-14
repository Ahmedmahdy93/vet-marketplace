import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { SellerForm } from '@/components/sellers/seller-form';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { resolveLocale } from '@/i18n/server';
import { isAdmin } from '@/lib/admin/forms';
import { requireStaff } from '@/lib/admin/server';
import { loadRegions } from '@/lib/region/server';
import { saveSeller } from '@/lib/sellers/actions';
import { sellersPath } from '@/lib/sellers/forms';

interface PageProps {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'admin.sellers' });
  return { title: t('new') };
}

/** Administrators only: a seller that signed the agreement, or the platform's own store. */
export default async function NewSellerPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const claims = await requireStaff(locale, sellersPath('/new'));
  if (!isAdmin(claims.roles)) notFound();
  const [regions, t] = await Promise.all([loadRegions(locale), getTranslations('admin.sellers')]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('new')}</CardTitle>
        <CardDescription>{t('newIntro')}</CardDescription>
      </CardHeader>
      <CardContent>
        <SellerForm regions={regions} action={saveSeller.bind(null, locale, null)} />
      </CardContent>
    </Card>
  );
}
