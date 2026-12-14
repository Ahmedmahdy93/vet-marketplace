import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { SellerFilterForm } from '@/components/sellers/seller-filter-form';
import { SellerStatusBadge } from '@/components/sellers/status-badges';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { isAdmin } from '@/lib/admin/forms';
import { requireStaff } from '@/lib/admin/server';
import { price } from '@/lib/money';
import { loadRegions } from '@/lib/region/server';
import { sellerFilterFrom, sellerPath, sellersHref, sellersPath } from '@/lib/sellers/forms';
import { loadSellers } from '@/lib/sellers/server';

interface PageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'admin.sellers' });
  return { title: t('title') };
}

export default async function SellersPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const filter = sellerFilterFrom(await searchParams);
  const [claims, { sellers, nextCursor }, regions, t, format] = await Promise.all([
    requireStaff(locale, sellersPath()),
    loadSellers(locale, filter),
    loadRegions(locale),
    getTranslations('admin.sellers'),
    getFormatter(),
  ]);
  const regionNames = new Map(regions.map((region) => [region.code, region.name]));

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-h2">{t('title')}</h2>
          <p className="mt-1 text-body-sm text-muted-foreground">{t('intro')}</p>
        </div>
        {isAdmin(claims.roles) && (
          <Link href={sellersPath('/new')} className={buttonVariants()}>
            {t('new')}
          </Link>
        )}
      </div>
      <SellerFilterForm filter={filter} />
      {sellers.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-body-sm text-muted-foreground">
          {t('empty')}
        </p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {sellers.map((seller) => (
            <li
              key={seller.id}
              className="flex flex-wrap items-center justify-between gap-3 p-4 text-card-foreground"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={sellerPath(seller.id)} className="text-title hover:underline">
                    {seller.name}
                  </Link>
                  <SellerStatusBadge status={seller.status} />
                  {seller.isPlatform && <Badge variant="outline">{t('platform')}</Badge>}
                </div>
                <p className="text-body-sm text-muted-foreground">
                  {seller.legalName} · {regionNames.get(seller.regionCode) ?? seller.regionCode}
                  {seller.city === '' ? '' : `, ${seller.city}`}
                </p>
                <p className="text-caption text-muted-foreground">
                  {t('scoreOf', { n: format.number(seller.score, 'integer') })} ·{' '}
                  {t('minOrderOf', { amount: price(seller.minOrderValue, locale) })} ·{' '}
                  {t('createdOn', { date: format.dateTime(new Date(seller.createdAt), 'short') })}
                </p>
              </div>
              <Link
                href={sellerPath(seller.id)}
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
              >
                {t('open')}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {nextCursor !== null && (
        <p>
          <Link
            href={sellersHref(filter, nextCursor)}
            className={buttonVariants({ variant: 'outline' })}
          >
            {t('more')}
          </Link>
        </p>
      )}
    </>
  );
}
