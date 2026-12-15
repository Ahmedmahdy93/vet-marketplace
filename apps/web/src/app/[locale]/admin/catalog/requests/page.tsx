import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { StaffRequestFilterForm } from '@/components/catalog/staff-request-filter-form';
import { RequestStatusBadge } from '@/components/sellers/status-badges';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { requireStaff } from '@/lib/admin/server';
import { requestPath, requestsHref, requestsPath, staffRequestFilterFrom } from '@/lib/catalog/ops';
import { loadProductRequests } from '@/lib/catalog/server';
import { sellerPath } from '@/lib/sellers/forms';
import { loadSellers } from '@/lib/sellers/server';

interface PageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'admin.requests' });
  return { title: t('title') };
}

/** The products sellers asked for: the open ones first, oldest at the bottom. */
export default async function RequestsPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const filter = staffRequestFilterFrom(await searchParams);
  const [{ requests, nextCursor }, sellersPage, t, format] = await Promise.all([
    loadProductRequests(locale, filter),
    loadSellers(locale, {}),
    getTranslations('admin.requests'),
    getFormatter(),
  ]);
  await requireStaff(locale, requestsPath());
  const sellerNames = new Map(sellersPage.sellers.map((seller) => [seller.id, seller.name]));

  return (
    <>
      <div>
        <h2 className="text-h2">{t('title')}</h2>
        <p className="mt-1 max-w-prose text-body-sm text-muted-foreground">{t('intro')}</p>
      </div>
      <StaffRequestFilterForm filter={filter} sellers={sellersPage.sellers} />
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
                    href={requestPath(request.id)}
                    dir="auto"
                    lang={request.nameLanguage}
                    className="text-title hover:underline"
                  >
                    {request.productName}
                  </Link>
                  <RequestStatusBadge status={request.status} />
                </div>
                <p className="text-body-sm text-muted-foreground">
                  <Link href={sellerPath(request.sellerId)} className="hover:underline">
                    {request.sellerName ?? sellerNames.get(request.sellerId) ?? t('unknownSeller')}
                  </Link>
                  {[request.brandText, request.packText]
                    .filter((part) => part !== null)
                    .map((part) => ` · ${part}`)
                    .join('')}{' '}
                  ·{' '}
                  {t('requestedOn', {
                    date: format.dateTime(new Date(request.createdAt), 'short'),
                  })}
                  {request.images.length > 0 && (
                    <>
                      {' '}
                      ·{' '}
                      {t('photos', {
                        count: request.images.length,
                        n: format.number(request.images.length, 'integer'),
                      })}
                    </>
                  )}
                </p>
              </div>
              <Link
                href={requestPath(request.id)}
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
            href={requestsHref(filter, nextCursor)}
            className={buttonVariants({ variant: 'outline' })}
          >
            {t('more')}
          </Link>
        </p>
      )}
    </>
  );
}
