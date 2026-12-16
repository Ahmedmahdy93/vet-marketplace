import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { FilterForm } from '@/components/forms/filter-form';
import { QuoteRequestStatusBadge } from '@/components/quotes/status-badges';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { isFiltered } from '@/lib/orders/forms';
import {
  deskQuoteFilterFrom,
  deskQuotePath,
  deskQuotesHref,
  deskQuotesPath,
  pricedCount,
  REQUEST_STATUSES,
} from '@/lib/quotes/forms';
import { loadDeskQuoteRequests } from '@/lib/quotes/server';

interface PageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'admin.quotes' });
  return { title: t('title') };
}

/**
 * Every request for quote, newest first: who asked, how many stores were asked and answered, and
 * when their answers are due. Staff read them; the buyer and the stores take every step.
 */
export default async function DeskQuotesPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const filter = deskQuoteFilterFrom(await searchParams);
  const [{ items, nextCursor }, t, statuses, format] = await Promise.all([
    loadDeskQuoteRequests(locale, filter),
    getTranslations('admin.quotes'),
    getTranslations('quotes.requestStatuses'),
    getFormatter(),
  ]);
  const count = (value: number) => ({ count: value, n: format.number(value, 'integer') });
  const narrowed = filter.sellerId !== undefined || filter.organizationId !== undefined;

  return (
    <>
      <div>
        <h2 className="text-h2">{t('title')}</h2>
        <p className="mt-1 max-w-prose text-body-sm text-muted-foreground">{t('intro')}</p>
      </div>
      <FilterForm
        path={deskQuotesPath()}
        hidden={{ sellerId: filter.sellerId, organizationId: filter.organizationId }}
        fields={[
          {
            kind: 'select',
            name: 'status',
            label: t('filters.status'),
            value: filter.status ?? '',
            anyLabel: t('filters.anyStatus'),
            options: REQUEST_STATUSES.map((status) => ({ value: status, label: statuses(status) })),
          },
        ]}
      />
      {narrowed && (
        <p className="text-body-sm text-muted-foreground">
          {t('narrowed')}{' '}
          <Link
            href={deskQuotesHref({ ...(filter.status !== undefined && { status: filter.status }) })}
            className="text-primary hover:underline"
          >
            {t('showAll')}
          </Link>
        </p>
      )}
      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-body-sm text-muted-foreground">
          {isFiltered(filter) ? t('emptyFiltered') : t('empty')}
        </p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {items.map((request) => (
            <li
              key={request.id}
              className="flex flex-wrap items-center justify-between gap-3 p-4 text-card-foreground"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={deskQuotePath(request.id)} className="text-title hover:underline">
                    {t('number', { number: request.number })}
                  </Link>
                  <QuoteRequestStatusBadge status={request.status} />
                </div>
                <p className="text-body-sm">
                  <bdi>{request.organizationName}</bdi>
                </p>
                <p className="text-body-sm text-muted-foreground">
                  {[
                    t('products', count(request.items.length)),
                    t('stores', count(request.quotes.length)),
                    t('answered', count(pricedCount(request.quotes))),
                  ].join(' · ')}
                </p>
                <p className="text-body-sm text-muted-foreground">
                  {t('sentOn', { date: format.dateTime(new Date(request.createdAt), 'short') })}
                  {request.status === 'open' && (
                    <>
                      {' · '}
                      {t('answerBy', {
                        date: format.dateTime(new Date(request.answerBy), 'short'),
                      })}
                    </>
                  )}
                </p>
              </div>
              <Link
                href={deskQuotePath(request.id)}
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
            href={deskQuotesHref(filter, nextCursor)}
            className={buttonVariants({ variant: 'outline' })}
          >
            {t('more')}
          </Link>
        </p>
      )}
    </>
  );
}
