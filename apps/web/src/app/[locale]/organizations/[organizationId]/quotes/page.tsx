import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { FilterForm } from '@/components/forms/filter-form';
import { QuoteRequestStatusBadge } from '@/components/quotes/status-badges';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { cartPath } from '@/lib/orders/forms';
import {
  pricedCount,
  quoteRequestFilterFrom,
  quoteRequestPath,
  quoteRequestsHref,
  quotesPath,
  REQUEST_STATUSES,
} from '@/lib/quotes/forms';
import { loadQuoteRequests } from '@/lib/quotes/server';

interface PageProps {
  params: Promise<{ locale: string; organizationId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'buyer.quotes' });
  return { title: t('title') };
}

/**
 * The organization's requests for quote, newest first: what each asked, how many stores answered,
 * and the day the stores' answers are due. A request starts from the cart or a product page.
 */
export default async function QuoteRequestsPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const { organizationId } = await params;
  const filter = quoteRequestFilterFrom(await searchParams);
  const [{ items, nextCursor }, t, statuses, format] = await Promise.all([
    loadQuoteRequests(locale, organizationId, filter),
    getTranslations('buyer.quotes'),
    getTranslations('quotes.requestStatuses'),
    getFormatter(),
  ]);
  const count = (value: number) => ({ count: value, n: format.number(value, 'integer') });

  return (
    <>
      <div>
        <h2 className="text-h2">{t('title')}</h2>
        <p className="mt-1 max-w-prose text-body-sm text-muted-foreground">
          {t.rich('intro', {
            cart: (chunks) => (
              <Link
                href={cartPath(organizationId)}
                className="text-primary underline-offset-4 hover:underline"
              >
                {chunks}
              </Link>
            ),
          })}
        </p>
      </div>
      <FilterForm
        path={quotesPath(organizationId)}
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
      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-body-sm text-muted-foreground">
          {filter.status === undefined ? t('empty') : t('emptyFiltered')}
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
                  <Link
                    href={quoteRequestPath(organizationId, request.id)}
                    className="text-title hover:underline"
                  >
                    {t('number', { number: request.number })}
                  </Link>
                  <QuoteRequestStatusBadge status={request.status} />
                </div>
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
                href={quoteRequestPath(organizationId, request.id)}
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
            href={quoteRequestsHref(organizationId, filter, nextCursor)}
            className={buttonVariants({ variant: 'outline' })}
          >
            {t('more')}
          </Link>
        </p>
      )}
    </>
  );
}
