import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { RequestFilterForm } from '@/components/seller/request-filter-form';
import { RequestStatusBadge } from '@/components/sellers/status-badges';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import {
  myRequestPath,
  myRequestsHref,
  myRequestsPath,
  requestFilterFrom,
} from '@/lib/seller/forms';
import { loadMyRequests, loadMySeller } from '@/lib/seller/server';

interface PageProps {
  params: Promise<{ locale: string; sellerId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'seller.requests' });
  return { title: t('title') };
}

/** The products the store asked for, newest first, and what staff decided. */
export default async function MyRequestsPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const { sellerId } = await params;
  const filter = requestFilterFrom(await searchParams);
  const path = myRequestsPath(sellerId);
  const [seller, { requests, nextCursor }, t, tOffers, format] = await Promise.all([
    loadMySeller(locale, sellerId),
    loadMyRequests(locale, sellerId, filter),
    getTranslations('seller.requests'),
    getTranslations('admin.offers'),
    getFormatter(),
  ]);

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-h2">{t('title')}</h2>
          <p className="mt-1 max-w-prose text-body-sm text-muted-foreground">{t('intro')}</p>
        </div>
        <Link href={myRequestsPath(seller.id, '/new')} className={buttonVariants()}>
          {t('new')}
        </Link>
      </div>
      <RequestFilterForm path={path} filter={filter} />
      {requests.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-body-sm text-muted-foreground">
          {t('empty')}
        </p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {requests.map((request) => (
            <li
              key={request.id}
              className="flex flex-wrap items-center justify-between gap-3 p-4 text-card-foreground"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={myRequestPath(seller.id, request.id)}
                    dir="auto"
                    className="text-title hover:underline"
                  >
                    {request.productName}
                  </Link>
                  <RequestStatusBadge status={request.status} />
                </div>
                <p className="text-body-sm text-muted-foreground">
                  {[request.brandText, request.packText]
                    .filter((part) => part !== null)
                    .map((part) => `${part} · `)
                    .join('')}
                  {t('requestedOn', {
                    date: format.dateTime(new Date(request.createdAt), 'short'),
                  })}
                </p>
              </div>
              <Link
                href={myRequestPath(seller.id, request.id)}
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
              >
                {tOffers('open')}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {nextCursor !== null && (
        <p>
          <Link
            href={myRequestsHref(seller.id, filter, nextCursor)}
            className={buttonVariants({ variant: 'outline' })}
          >
            {t('more')}
          </Link>
        </p>
      )}
    </>
  );
}
