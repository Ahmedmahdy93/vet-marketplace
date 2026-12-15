import { MapPin, Tags, Users } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { SellerStatusBadge } from '@/components/sellers/status-badges';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Link, redirect } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { SELLER_APPLY_PATH, sellerAreaEntry, sellerAreaPath } from '@/lib/seller/forms';
import { loadMySellers } from '@/lib/seller/server';
import { SELLER_JOIN_PATH } from '@/lib/sellers/forms';

interface PageProps {
  params: Promise<{ locale: string }>;
}

const POINTS = [
  { key: 'reach', Icon: MapPin },
  { key: 'prices', Icon: Tags },
  { key: 'team', Icon: Users },
] as const;

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'seller.landing' });
  return { title: t('title') };
}

/**
 * The door to the seller dashboard: a person with one store goes straight to it; with several
 * they choose; with none they read what selling here means and apply, or join a team.
 */
export default async function SellerAreaPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const sellers = await loadMySellers(locale);
  const entry = sellerAreaEntry(sellers);
  if (entry !== undefined) redirect({ href: entry, locale });
  const [t, roles] = await Promise.all([
    getTranslations('seller'),
    getTranslations('organizations.roles'),
  ]);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 md:px-6 md:py-12">
      <p className="text-label text-primary">{t('eyebrow')}</p>
      {sellers.length > 0 ? (
        <section aria-labelledby="your-stores">
          <h1 id="your-stores" className="text-h1">
            {t('landing.stores')}
          </h1>
          <p className="mt-2 text-body-sm text-muted-foreground">{t('landing.choose')}</p>
          <ul className="mt-6 grid gap-4 sm:grid-cols-2">
            {sellers.map((seller) => (
              <li key={seller.id}>
                <Link
                  href={sellerAreaPath(seller.id)}
                  className="block h-full rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Card className="h-full transition-colors hover:bg-accent/40">
                    <CardHeader>
                      <CardTitle>{seller.name}</CardTitle>
                      {seller.role !== null && (
                        <CardDescription>{roles(seller.role)}</CardDescription>
                      )}
                      <div className="mt-1">
                        <SellerStatusBadge status={seller.status} />
                      </div>
                    </CardHeader>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <>
          <h1 className="text-h1">{t('landing.title')}</h1>
          <p className="mt-2 max-w-prose text-body text-muted-foreground">{t('landing.intro')}</p>
          <ul className="mt-8 grid gap-4 sm:grid-cols-3">
            {POINTS.map(({ key, Icon }) => (
              <li key={key} className="rounded-xl border bg-card p-4">
                <Icon aria-hidden="true" className="size-6 text-primary" />
                <h2 className="mt-3 text-title">{t(`landing.points.${key}.title`)}</h2>
                <p className="mt-1 text-body-sm text-muted-foreground">
                  {t(`landing.points.${key}.text`)}
                </p>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="mt-8 flex flex-wrap gap-3">
        <Link href={SELLER_APPLY_PATH} className={buttonVariants()}>
          {t('landing.apply')}
        </Link>
        <Link href={SELLER_JOIN_PATH} className={buttonVariants({ variant: 'outline' })}>
          {t('landing.join')}
        </Link>
      </div>
    </div>
  );
}
