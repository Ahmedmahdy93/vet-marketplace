import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { SellerJoinForm } from '@/components/sellers/seller-join-form';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { resolveLocale } from '@/i18n/server';
import { requireClaims } from '@/lib/auth/server';
import { acceptSellerInvite } from '@/lib/sellers/actions';
import { SELLER_JOIN_PATH } from '@/lib/sellers/forms';

interface PageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'sellers.join' });
  return { title: t('title') };
}

/** Where a person enters the invite code for a seller's team; signed in first, like `/join`. */
export default async function SellerJoinPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const query = await searchParams;
  const code = typeof query.code === 'string' ? query.code : undefined;
  await requireClaims(
    locale,
    code === undefined ? SELLER_JOIN_PATH : `${SELLER_JOIN_PATH}?code=${encodeURIComponent(code)}`,
  );
  const t = await getTranslations('sellers.join');

  return (
    <div className="mx-auto w-full max-w-md px-4 py-8 md:py-16">
      <Card>
        <CardHeader>
          <CardTitle>{t('title')}</CardTitle>
          <CardDescription>{t('intro')}</CardDescription>
        </CardHeader>
        <CardContent>
          <SellerJoinForm action={acceptSellerInvite.bind(null, locale)} initialCode={code} />
        </CardContent>
      </Card>
    </div>
  );
}
