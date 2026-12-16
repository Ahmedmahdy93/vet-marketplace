import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { FilterForm } from '@/components/forms/filter-form';
import { QuoteStatusBadge } from '@/components/quotes/status-badges';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { price } from '@/lib/money';
import { loadRegions } from '@/lib/organizations/server';
import {
  myQuotePath,
  myQuotesHref,
  myQuotesPath,
  QUOTE_STATUSES,
  sellerQuoteFilterFrom,
} from '@/lib/quotes/forms';
import { loadMyQuotes } from '@/lib/quotes/server';

interface PageProps {
  params: Promise<{ locale: string; sellerId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'seller.quotes' });
  return { title: t('title') };
}

/**
 * The requests for quote buyers sent the store, newest first: new ones waiting for prices with the
 * day they are due, prices waiting for the buyer, and how each ended.
 */
export default async function MyQuotesPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const { sellerId } = await params;
  const filter = sellerQuoteFilterFrom(await searchParams);
  const [{ items, nextCursor }, regions, t, statuses, format] = await Promise.all([
    loadMyQuotes(locale, sellerId, filter),
    loadRegions(locale),
    getTranslations('seller.quotes'),
    getTranslations('quotes.statuses'),
    getFormatter(),
  ]);
  const regionName = new Map(regions.map((region) => [region.code, region.name]));
  const when = (iso: string) => format.dateTime(new Date(iso), 'short');

  return (
    <>
      <div>
        <h2 className="text-h2">{t('title')}</h2>
        <p className="mt-1 max-w-prose text-body-sm text-muted-foreground">{t('intro')}</p>
      </div>
      <FilterForm
        path={myQuotesPath(sellerId)}
        fields={[
          {
            kind: 'select',
            name: 'status',
            label: t('filters.status'),
            value: filter.status ?? '',
            anyLabel: t('filters.anyStatus'),
            options: QUOTE_STATUSES.map((status) => ({ value: status, label: statuses(status) })),
          },
        ]}
      />
      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-body-sm text-muted-foreground">
          {filter.status === undefined ? t('empty') : t('emptyFiltered')}
        </p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {items.map((quote) => (
            <li
              key={quote.id}
              className="flex flex-wrap items-center justify-between gap-3 p-4 text-card-foreground"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={myQuotePath(sellerId, quote.id)}
                    className="text-title hover:underline"
                  >
                    {t('number', { number: quote.request.number })}
                  </Link>
                  <QuoteStatusBadge status={quote.status} />
                </div>
                <p className="text-body-sm">
                  <bdi>{quote.request.organizationName}</bdi> ·{' '}
                  {regionName.get(quote.request.regionCode) ?? quote.request.regionCode} ·{' '}
                  {t('products', {
                    count: quote.items.length,
                    n: format.number(quote.items.length, 'integer'),
                  })}
                </p>
                <p className="text-body-sm text-muted-foreground">
                  {t('receivedOn', { date: when(quote.createdAt) })}
                  {quote.status === 'requested' && (
                    <>
                      {' · '}
                      {t('answerBy', { date: when(quote.request.answerBy) })}
                    </>
                  )}
                  {quote.status === 'submitted' && quote.validUntil !== null && (
                    <>
                      {' · '}
                      {t('validUntil', { date: when(quote.validUntil) })}
                    </>
                  )}
                </p>
              </div>
              <div className="flex items-center gap-3">
                {quote.totals !== null && (
                  <p className="text-title">
                    <bdi>{price(quote.totals.total, locale)}</bdi>
                  </p>
                )}
                <Link
                  href={myQuotePath(sellerId, quote.id)}
                  className={buttonVariants({ variant: 'outline', size: 'sm' })}
                >
                  {t('open')}
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
      {nextCursor !== null && (
        <p>
          <Link
            href={myQuotesHref(sellerId, filter, nextCursor)}
            className={buttonVariants({ variant: 'outline' })}
          >
            {t('more')}
          </Link>
        </p>
      )}
    </>
  );
}
