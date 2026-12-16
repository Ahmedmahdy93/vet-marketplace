import { CircleCheck } from 'lucide-react';
import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { ActionButton } from '@/components/forms/action-button';
import { ReasonForm } from '@/components/forms/reason-form';
import { AcceptQuoteForm } from '@/components/quotes/quote-forms';
import { QuoteCard } from '@/components/quotes/quote-sections';
import { QuoteRequestStatusBadge } from '@/components/quotes/status-badges';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { price } from '@/lib/money';
import { isPaymentMethod, orderPath } from '@/lib/orders/forms';
import { loadRegions } from '@/lib/organizations/server';
import { acceptQuote, cancelQuoteRequest, rejectQuote } from '@/lib/quotes/actions';
import { MAX_QUOTE_REASON_LENGTH, quotesPath, sentFrom } from '@/lib/quotes/forms';
import { loadItemNames, loadQuoteRequest, quotesEnabled } from '@/lib/quotes/server';

interface PageProps {
  params: Promise<{ locale: string; organizationId: string; requestId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const { organizationId, requestId } = await params;
  const [request, t] = await Promise.all([
    loadQuoteRequest(locale, organizationId, requestId),
    getTranslations({ locale, namespace: 'buyer.quotes' }),
  ]);
  return { title: t('number', { number: request.number }) };
}

/**
 * One request as the buyer follows it: the products asked, each store's answer side by side with
 * its totals, and the step to take on each (accept one, which places the order at its prices, or
 * turn it down). The whole request can be cancelled while any store's answer is still open.
 */
export default async function QuoteRequestPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const { organizationId, requestId } = await params;
  const sent = sentFrom(await searchParams);
  const [request, regions, enabled, t, format] = await Promise.all([
    loadQuoteRequest(locale, organizationId, requestId),
    loadRegions(locale),
    quotesEnabled(locale),
    getTranslations('buyer.quotes'),
    getFormatter(),
  ]);
  const items = await loadItemNames(locale, request.items);
  const regionName =
    regions.find((region) => region.code === request.regionCode)?.name ?? request.regionCode;
  const open = (status: string) => status === 'requested' || status === 'submitted';

  return (
    <>
      <div className="space-y-1">
        <p className="text-body-sm">
          <Link
            href={quotesPath(organizationId)}
            className="text-primary underline-offset-4 hover:underline"
          >
            {t('back')}
          </Link>
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-h2">{t('number', { number: request.number })}</h2>
          <QuoteRequestStatusBadge status={request.status} />
        </div>
        <p className="text-body-sm text-muted-foreground">
          {t('sentOn', { date: format.dateTime(new Date(request.createdAt), 'long') })} ·{' '}
          {t('deliversTo', { region: regionName })}
        </p>
      </div>
      {sent && (
        <Alert variant="success" icon={<CircleCheck />}>
          <AlertTitle>{t('sent.title')}</AlertTitle>
          <AlertDescription>
            {t('sent.text', {
              count: request.quotes.length,
              n: format.number(request.quotes.length, 'integer'),
              date: format.dateTime(new Date(request.answerBy), 'long'),
            })}
          </AlertDescription>
        </Alert>
      )}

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
        {request.status === 'open' && (
          <p className="text-body-sm text-muted-foreground">
            {t('answerBy', { date: format.dateTime(new Date(request.answerBy), 'long') })}
          </p>
        )}
      </section>

      <section aria-labelledby="request-quotes" className="space-y-4">
        <h3 id="request-quotes" className="text-h3">
          {t('quotes')}
        </h3>
        {!enabled && request.status === 'open' && (
          <p className="text-body-sm text-muted-foreground">{t('paused')}</p>
        )}
        {request.quotes.map((quote) => {
          const methods = quote.paymentMethods.filter(isPaymentMethod);
          const canAccept = enabled && quote.nextActions.includes('accept') && methods.length > 0;
          const othersOpen = request.quotes.some(
            (other) => other.id !== quote.id && open(other.status),
          );
          return (
            <QuoteCard
              key={quote.id}
              quote={quote}
              items={items}
              locale={locale}
              audience="buyer"
              title={quote.sellerName}
            >
              {quote.orderId !== null && (
                <Link
                  href={orderPath(organizationId, quote.orderId)}
                  className={buttonVariants({ variant: 'outline' })}
                >
                  {t('openOrder')}
                </Link>
              )}
              {canAccept && quote.totals !== null && (
                <div className="space-y-2 border-t pt-4">
                  <h5 className="text-title">{t('accept.title')}</h5>
                  <p className="text-body-sm text-muted-foreground">{t('accept.intro')}</p>
                  <AcceptQuoteForm
                    methods={methods}
                    idempotencyKey={crypto.randomUUID()}
                    othersOpen={othersOpen}
                    storeName={quote.sellerName}
                    total={price(quote.totals.total, locale)}
                    action={acceptQuote.bind(
                      null,
                      locale,
                      organizationId,
                      quote.id,
                      quote.version,
                      methods,
                    )}
                  />
                </div>
              )}
              {quote.nextActions.includes('reject') && (
                <details className="border-t pt-4">
                  <summary className="cursor-pointer text-label text-primary">
                    {t('reject.title')}
                  </summary>
                  <div className="mt-3">
                    <ReasonForm
                      label={t('reject.reason')}
                      hint={t('reject.reasonHint')}
                      submit={t('reject.submit')}
                      success={t('reject.done')}
                      maxLength={MAX_QUOTE_REASON_LENGTH}
                      action={rejectQuote.bind(
                        null,
                        locale,
                        organizationId,
                        quote.id,
                        quote.version,
                      )}
                    />
                  </div>
                </details>
              )}
            </QuoteCard>
          );
        })}
      </section>

      {request.canCancel && (
        <section aria-labelledby="request-cancel" className="space-y-2 rounded-xl border p-4">
          <h3 id="request-cancel" className="text-h3">
            {t('cancel.title')}
          </h3>
          <p className="text-body-sm text-muted-foreground">{t('cancel.intro')}</p>
          <ActionButton
            variant="destructive"
            confirmMessage={t('cancel.confirm')}
            action={cancelQuoteRequest.bind(
              null,
              locale,
              organizationId,
              request.id,
              request.version,
            )}
          >
            {t('cancel.submit')}
          </ActionButton>
        </section>
      )}
    </>
  );
}
