import { PauseCircle } from 'lucide-react';
import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { ActionButton } from '@/components/forms/action-button';
import { ReasonForm } from '@/components/forms/reason-form';
import { type AnswerRow, QuoteAnswerForm } from '@/components/quotes/quote-forms';
import { QuoteCard } from '@/components/quotes/quote-sections';
import { QuoteStatusBadge } from '@/components/quotes/status-badges';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { isZeroAmount, price } from '@/lib/money';
import { loadRegions } from '@/lib/organizations/server';
import { declineQuote, submitQuote, withdrawQuote } from '@/lib/quotes/actions';
import {
  answerDefaults,
  answerItems,
  MAX_QUOTE_REASON_LENGTH,
  myQuotesPath,
  validityDays,
} from '@/lib/quotes/forms';
import { loadItemNames, loadMyQuote, quotesEnabled } from '@/lib/quotes/server';
import { myOrderPath } from '@/lib/seller/forms';

interface PageProps {
  params: Promise<{ locale: string; sellerId: string; quoteId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const { sellerId, quoteId } = await params;
  const [quote, t] = await Promise.all([
    loadMyQuote(locale, sellerId, quoteId),
    getTranslations({ locale, namespace: 'seller.quotes' }),
  ]);
  return { title: t('number', { number: quote.request.number }) };
}

/**
 * One request as the store's team answers it: what the buyer asks for and where it goes, the
 * store's own offer on each product (its price for those packs is the most it may quote), and the
 * answer: prices with how long they hold and the delivery fee, or a refusal. Prices sent can be
 * changed or taken back while the buyer has not decided.
 */
export default async function MyQuotePage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const { sellerId, quoteId } = await params;
  const [quote, regions, enabled, t, format] = await Promise.all([
    loadMyQuote(locale, sellerId, quoteId),
    loadRegions(locale),
    quotesEnabled(locale),
    getTranslations('seller.quotes'),
    getFormatter(),
  ]);
  const names = await loadItemNames(locale, quote.items);
  const { request } = quote;
  const regionName =
    regions.find((region) => region.code === request.regionCode)?.name ?? request.regionCode;
  const when = (iso: string) => format.dateTime(new Date(iso), 'long');
  const canSubmit = enabled && quote.nextActions.includes('submit');
  const rows: AnswerRow[] = quote.items.flatMap((item) => {
    const name = names.get(item.id);
    return item.offer === null || name === undefined
      ? []
      : [
          {
            itemId: item.id,
            name: name.name,
            language: name.language,
            pack: name.pack,
            asked: item.quantity,
            ceiling: price(item.offer.unitPrice, locale),
            available: item.offer.available,
          },
        ];
  });
  const days = validityDays(new Date());

  return (
    <>
      <div className="space-y-1">
        <p className="text-body-sm">
          <Link
            href={myQuotesPath(sellerId)}
            className="text-primary underline-offset-4 hover:underline"
          >
            {t('back')}
          </Link>
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-h2">{t('number', { number: request.number })}</h2>
          <QuoteStatusBadge status={quote.status} />
        </div>
        <p className="text-body-sm text-muted-foreground">
          <bdi>{request.organizationName}</bdi> · {t('deliversTo', { region: regionName })} ·{' '}
          {t('receivedOn', { date: when(quote.createdAt) })}
        </p>
        {quote.status === 'requested' && (
          <p className="text-body">{t('answerBy', { date: when(request.answerBy) })}</p>
        )}
      </div>
      {!enabled && quote.nextActions.includes('submit') && (
        <Alert variant="warning" icon={<PauseCircle />}>
          <AlertDescription>{t('paused')}</AlertDescription>
        </Alert>
      )}

      <section aria-labelledby="quote-items" className="space-y-3 rounded-xl border bg-card p-4">
        <h3 id="quote-items" className="text-h3">
          {t('items')}
        </h3>
        <ul className="divide-y">
          {quote.items.map((item) => {
            const name = names.get(item.id);
            return (
              <li key={item.id} className="space-y-1 py-3">
                <p className="text-body font-medium" lang={name?.language}>
                  {name?.name}
                  {name?.pack !== undefined && (
                    <span className="font-normal text-muted-foreground">
                      {' · '}
                      <bdi>{name.pack}</bdi>
                    </span>
                  )}
                </p>
                <p className="text-body-sm text-muted-foreground">
                  {t('asked', {
                    count: item.quantity,
                    n: format.number(item.quantity, 'integer'),
                  })}
                </p>
                {item.offer === null ? (
                  <p className="text-body-sm text-warning">
                    {t('noOffer', { region: regionName })}
                  </p>
                ) : (
                  <p className="text-body-sm text-muted-foreground">
                    <bdi>{t('yourOffer', { price: price(item.offer.unitPrice, locale) })}</bdi>
                    {' · '}
                    {t('availableNow', {
                      count: item.offer.available,
                      n: format.number(item.offer.available, 'integer'),
                    })}
                    {item.offer.minOrderQuantity > item.quantity && (
                      <>
                        {' · '}
                        {t('belowMinimum', {
                          count: item.offer.minOrderQuantity,
                          n: format.number(item.offer.minOrderQuantity, 'integer'),
                        })}
                      </>
                    )}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
        {request.note !== null && (
          <div className="space-y-1 border-t pt-3">
            <p className="text-caption text-muted-foreground">{t('buyerNote')}</p>
            <p
              lang={request.noteLanguage ?? undefined}
              dir="auto"
              className="text-body-sm whitespace-pre-line"
            >
              {request.note}
            </p>
          </div>
        )}
      </section>

      {quote.revision > 0 && (
        <QuoteCard
          quote={quote}
          items={names}
          locale={locale}
          audience="seller"
          title={t('yourPrices')}
        >
          {quote.orderId !== null && (
            <Link
              href={myOrderPath(sellerId, quote.orderId)}
              className={buttonVariants({ variant: 'outline' })}
            >
              {t('openOrder')}
            </Link>
          )}
          {quote.nextActions.includes('withdraw') && (
            <div className="space-y-2 border-t pt-4">
              <p className="text-body-sm text-muted-foreground">{t('withdraw.intro')}</p>
              <ActionButton
                variant="outline"
                confirmMessage={t('withdraw.confirm')}
                action={withdrawQuote.bind(null, locale, sellerId, quote.id, quote.version)}
              >
                {t('withdraw.submit')}
              </ActionButton>
            </div>
          )}
        </QuoteCard>
      )}
      {quote.revision === 0 && quote.status !== 'requested' && (
        <QuoteCard
          quote={quote}
          items={names}
          locale={locale}
          audience="seller"
          title={t('yourAnswer')}
        />
      )}

      {canSubmit && (
        <section aria-labelledby="quote-answer" className="space-y-4 rounded-xl border bg-card p-4">
          <h3 id="quote-answer" className="text-h3">
            {quote.revision > 0 ? t('answer.reviseTitle') : t('answer.title')}
          </h3>
          <p className="max-w-prose text-body-sm text-muted-foreground">
            {t('answer.intro')}
            {quote.defaultDeliveryFee !== null && (
              <>
                {' '}
                {isZeroAmount(quote.defaultDeliveryFee)
                  ? t('answer.usualFeeFree')
                  : t('answer.usualFee', { fee: price(quote.defaultDeliveryFee, locale) })}
              </>
            )}
          </p>
          {rows.length === 0 ? (
            <p className="text-body-sm text-muted-foreground">{t('answer.nothingToPrice')}</p>
          ) : (
            <QuoteAnswerForm
              rows={rows}
              defaults={answerDefaults(quote, new Date())}
              validity={days}
              answered={quote.revision > 0}
              action={submitQuote.bind(
                null,
                locale,
                sellerId,
                quote.id,
                quote.version,
                answerItems(quote.items),
              )}
            />
          )}
        </section>
      )}

      {quote.nextActions.includes('decline') && (
        <section aria-labelledby="quote-decline" className="space-y-2 rounded-xl border p-4">
          <h3 id="quote-decline" className="text-h3">
            {t('decline.title')}
          </h3>
          <ReasonForm
            label={t('decline.reason')}
            hint={t('decline.reasonHint')}
            submit={t('decline.submit')}
            success={t('decline.done')}
            confirmMessage={t('decline.confirm')}
            maxLength={MAX_QUOTE_REASON_LENGTH}
            action={declineQuote.bind(null, locale, sellerId, quote.id, quote.version)}
          />
        </section>
      )}
    </>
  );
}
