import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { QuoteCard } from '@/components/quotes/quote-sections';
import { QuoteRequestStatusBadge } from '@/components/quotes/status-badges';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { buyerPath } from '@/lib/buyers/forms';
import { deskOrderPath } from '@/lib/orders/forms';
import { loadRegions } from '@/lib/organizations/server';
import { deskQuotesPath } from '@/lib/quotes/forms';
import { loadDeskQuoteRequest, loadItemNames } from '@/lib/quotes/server';
import { sellerPath } from '@/lib/sellers/forms';

interface PageProps {
  params: Promise<{ locale: string; requestId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const { requestId } = await params;
  const [request, t] = await Promise.all([
    loadDeskQuoteRequest(locale, requestId),
    getTranslations({ locale, namespace: 'admin.quotes' }),
  ]);
  return { title: t('number', { number: request.number }) };
}

/**
 * One request as staff read it: the buyer, the governorate, the products asked and every store's
 * answer with its prices, totals and the order it became. Nothing here changes it.
 */
export default async function DeskQuotePage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const { requestId } = await params;
  const [request, regions, t, format] = await Promise.all([
    loadDeskQuoteRequest(locale, requestId),
    loadRegions(locale),
    getTranslations('admin.quotes'),
    getFormatter(),
  ]);
  const items = await loadItemNames(locale, request.items);
  const regionName =
    regions.find((region) => region.code === request.regionCode)?.name ?? request.regionCode;

  return (
    <>
      <div className="space-y-1">
        <p className="text-body-sm">
          <Link href={deskQuotesPath()} className="text-primary underline-offset-4 hover:underline">
            {t('back')}
          </Link>
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-h2">{t('number', { number: request.number })}</h2>
          <QuoteRequestStatusBadge status={request.status} />
        </div>
        <p className="text-body-sm text-muted-foreground">
          <Link href={buyerPath(request.organizationId)} className="text-primary hover:underline">
            <bdi>{request.organizationName}</bdi>
          </Link>
          {' · '}
          {t('sentOn', { date: format.dateTime(new Date(request.createdAt), 'long') })}
          {' · '}
          {t('deliversTo', { region: regionName })}
        </p>
      </div>

      <section aria-labelledby="request-items" className="space-y-3 rounded-xl border bg-card p-4">
        <h3 id="request-items" className="text-h3">
          {t('items')}
        </h3>
        <ul className="divide-y">
          {request.items.map((item) => {
            const name = items.get(item.id);
            return (
              <li key={item.id} className="flex flex-wrap justify-between gap-3 py-2 text-body">
                <span lang={name?.language}>
                  {name?.name}
                  {name?.pack !== undefined && (
                    <span className="text-muted-foreground">
                      {' · '}
                      <bdi>{name.pack}</bdi>
                    </span>
                  )}
                </span>
                <span className="text-muted-foreground">
                  {t('packs', {
                    count: item.quantity,
                    n: format.number(item.quantity, 'integer'),
                  })}
                </span>
              </li>
            );
          })}
        </ul>
        {request.note !== null && (
          <p
            lang={request.noteLanguage ?? undefined}
            dir="auto"
            className="border-s-2 ps-3 text-body-sm whitespace-pre-line"
          >
            {request.note}
          </p>
        )}
        <p className="text-body-sm text-muted-foreground">
          {request.status === 'open'
            ? t('answerBy', { date: format.dateTime(new Date(request.answerBy), 'long') })
            : request.closedAt !== null &&
              t('closedOn', { date: format.dateTime(new Date(request.closedAt), 'long') })}
        </p>
      </section>

      <section aria-labelledby="request-quotes" className="space-y-4">
        <h3 id="request-quotes" className="text-h3">
          {t('quotes')}
        </h3>
        {request.quotes.map((quote) => (
          <QuoteCard
            key={quote.id}
            quote={quote}
            items={items}
            locale={locale}
            audience="staff"
            title={quote.sellerName}
          >
            <p className="flex flex-wrap gap-3">
              <Link
                href={sellerPath(quote.sellerId)}
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
              >
                {t('openStore')}
              </Link>
              {quote.orderId !== null && (
                <Link
                  href={deskOrderPath(quote.orderId)}
                  className={buttonVariants({ variant: 'outline', size: 'sm' })}
                >
                  {t('openOrder')}
                </Link>
              )}
            </p>
          </QuoteCard>
        ))}
      </section>
    </>
  );
}
