import { useFormatter, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import type { Locale } from '@/i18n/routing';
import { price } from '@/lib/money';
import { isDiscounted, type ItemName, type Quote } from '@/lib/quotes/forms';
import { QuoteStatusBadge } from './status-badges';

/** Whose eyes read the quote: the words for reasons and endings differ. */
export type QuoteAudience = 'buyer' | 'seller' | 'staff';

interface QuoteCardProps {
  quote: Pick<
    Quote,
    | 'sellerName'
    | 'status'
    | 'revision'
    | 'validUntil'
    | 'note'
    | 'noteLanguage'
    | 'reason'
    | 'cancelledBecause'
    | 'lines'
    | 'totals'
    | 'submittedAt'
  >;
  /** The request's items by id, to name each line and the items left unpriced. */
  items: ReadonlyMap<string, ItemName>;
  locale: Locale;
  audience: QuoteAudience;
  /** The heading: the store's name for the buyer and staff, "Your prices" for the store. */
  title: string;
  /** What the reader may do, and links such as the order it became. */
  children?: ReactNode;
}

/**
 * One store's answer: its status, every line with the price quoted (and the store's own price
 * when the quote is lower), the totals with delivery, how long the prices hold and the note.
 */
export function QuoteCard({ quote, items, locale, audience, title, children }: QuoteCardProps) {
  const t = useTranslations('quotes.card');
  const format = useFormatter();
  const priced = new Set(quote.lines.map((line) => line.itemId));
  const unpriced = quote.revision > 0 ? [...items].filter(([id]) => !priced.has(id)) : [];
  const ending =
    quote.status === 'requested'
      ? t(`waiting.${audience}`)
      : quote.status === 'cancelled' && quote.cancelledBecause !== null
        ? t(`cancelledBecause.${audience}.${quote.cancelledBecause}`)
        : quote.status === 'expired'
          ? t(`expired.${audience}.${quote.revision > 0 ? 'prices' : 'unanswered'}`)
          : undefined;
  return (
    <section className="rounded-xl border bg-card">
      <div className="flex flex-wrap items-center gap-3 border-b p-4">
        <h4 className="text-title">{title}</h4>
        <QuoteStatusBadge status={quote.status} />
        {quote.revision > 1 && (
          <span className="text-body-sm text-muted-foreground">{t('revised')}</span>
        )}
      </div>
      <div className="space-y-4 p-4">
        {ending !== undefined && <p className="text-body-sm text-muted-foreground">{ending}</p>}
        {quote.reason !== null && (
          <p className="text-body-sm">
            {t(`reason.${audience}.${quote.status === 'rejected' ? 'buyer' : 'store'}`)}{' '}
            <bdi className="whitespace-pre-line">{quote.reason}</bdi>
          </p>
        )}
        {quote.lines.length > 0 && (
          <ul className="divide-y rounded-lg border">
            {quote.lines.map((line) => {
              const item = items.get(line.itemId);
              return (
                <li
                  key={line.itemId}
                  className="flex flex-wrap items-start justify-between gap-3 p-3"
                >
                  <div className="min-w-0">
                    <p className="text-body font-medium" lang={item?.language}>
                      {item?.name ?? t('unknownProduct')}
                    </p>
                    <p className="text-body-sm text-muted-foreground">
                      {item?.pack !== undefined && (
                        <>
                          <bdi>{item.pack}</bdi>
                          {' · '}
                        </>
                      )}
                      <bdi>
                        {t('quantityAt', {
                          count: line.quantity,
                          n: format.number(line.quantity, 'integer'),
                          price: price(line.unitPrice, locale),
                        })}
                      </bdi>
                      {isDiscounted(line) && (
                        <>
                          {' · '}
                          <bdi>{t('listPrice', { price: price(line.listUnitPrice, locale) })}</bdi>
                        </>
                      )}
                    </p>
                  </div>
                  <p className="text-body font-medium">
                    <bdi>{price(line.lineTotal, locale)}</bdi>
                  </p>
                </li>
              );
            })}
          </ul>
        )}
        {unpriced.length > 0 && (
          <p className="text-body-sm text-muted-foreground">
            {t('unpriced', {
              names: unpriced.map(([, item]) => item.name).join(locale === 'ar' ? '، ' : ', '),
            })}
          </p>
        )}
        {quote.totals !== null && (
          <dl className="space-y-1 text-body-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">{t('linesTotal')}</dt>
              <dd>
                <bdi>{price(quote.totals.linesTotal, locale)}</bdi>
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">{t('deliveryFee')}</dt>
              <dd>
                <bdi>{price(quote.totals.deliveryFee, locale)}</bdi>
              </dd>
            </div>
            <div className="flex justify-between gap-4 text-title">
              <dt>{t('total')}</dt>
              <dd>
                <bdi>{price(quote.totals.total, locale)}</bdi>
              </dd>
            </div>
          </dl>
        )}
        {quote.validUntil !== null && quote.revision > 0 && (
          <p className="text-body-sm text-muted-foreground">
            {t('validUntil', { date: format.dateTime(new Date(quote.validUntil), 'short') })}
            {quote.submittedAt !== null && (
              <>
                {' · '}
                {t('submittedAt', { date: format.dateTime(new Date(quote.submittedAt), 'long') })}
              </>
            )}
          </p>
        )}
        {quote.note !== null && (
          <p
            lang={quote.noteLanguage ?? undefined}
            dir="auto"
            className="border-s-2 ps-3 text-body-sm whitespace-pre-line"
          >
            {quote.note}
          </p>
        )}
        {children}
      </div>
    </section>
  );
}
