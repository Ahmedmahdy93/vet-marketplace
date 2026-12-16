import { getFormatter, getTranslations } from 'next-intl/server';
import { Fragment, type ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import { direction, type Locale, routing } from '@/i18n/routing';
import { isZeroAmount, percent, price } from '@/lib/money';
import {
  addressText,
  type InvoiceNames,
  invoiceLanguages,
  nameIn,
  vatItemized,
} from '@/lib/orders/forms';
import type { Invoice, InvoiceLine } from '@/lib/orders/server';
import { cn } from '@/lib/utils';
import { PrintButton } from './print-button';

async function voiceOf(language: Locale) {
  const [t, format] = await Promise.all([
    getTranslations({ locale: language, namespace: 'invoice' }),
    getFormatter({ locale: language }),
  ]);
  return { language, t, format };
}

type Voice = Awaited<ReturnType<typeof voiceOf>>;

interface Text {
  readonly language: Locale;
  readonly text: string;
}

/**
 * One text in each language, the reader's first: the others under it, smaller, or after it on
 * the same line. Stacked texts all align to the reader's start (or end), whatever their own
 * direction, so an English line under an Arabic one starts where the Arabic starts: that takes
 * physical alignment, as browsers resolve `start` against each text's own direction (and
 * Chromium does not honour `match-parent`). The inline separator stays outside the texts, so it
 * sits between them in either direction.
 */
function Bilingual({
  texts,
  inline = false,
  align = 'start',
}: {
  texts: readonly Text[];
  inline?: boolean;
  align?: 'start' | 'end';
}) {
  const readerIsRtl = texts[0] !== undefined && direction(texts[0].language) === 'rtl';
  const side = (align === 'start') === readerIsRtl ? 'text-right' : 'text-left';
  return (
    <span className={inline ? 'inline' : 'block'}>
      {texts.map(({ language, text }, index) => (
        <Fragment key={language}>
          {index > 0 && inline && ' / '}
          <span
            lang={language}
            dir={direction(language)}
            className={cn(
              !inline && ['block', side],
              index > 0 && 'text-body-sm font-normal text-muted-foreground',
            )}
          >
            {text}
          </span>
        </Fragment>
      ))}
    </span>
  );
}

function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 py-1.5">
      <dt className="text-body-sm text-muted-foreground">{label}</dt>
      <dd className="text-body">{children}</dd>
    </div>
  );
}

/**
 * An order's invoice, the same document for the buyer, the store and staff (the API's
 * `GET …/orders/{orderId}/invoice`): every label in Arabic and English, the reader's language
 * first; product, pack and governorate names in both; amounts and dates as the order froze them.
 * The page's chrome hides when it prints, so "Save as PDF" keeps only the invoice.
 */
export async function InvoiceDocument({ invoice, locale }: { invoice: Invoice; locale: Locale }) {
  const voices = await Promise.all(
    invoiceLanguages(locale, invoice.languages, routing.locales).map(voiceOf),
  );
  const both = (pick: (voice: Voice) => string): Text[] =>
    voices.map((voice) => ({ language: voice.language, text: pick(voice) }));
  const label = (pick: (voice: Voice) => string, align: 'start' | 'end' = 'start') => (
    <Bilingual texts={both(pick)} align={align} />
  );
  const names = (values: InvoiceNames, fallback: string): Text[] =>
    voices.map(({ language }) => ({ language, text: nameIn(values, language) ?? fallback }));
  const place = (address: {
    addressLine: string;
    city: string;
    regionCode: string;
    regionNames: InvoiceNames;
  }) => (
    <>
      <span dir="auto">{addressText(address.addressLine, address.city)}</span>
      {' · '}
      <Bilingual inline texts={names(address.regionNames, address.regionCode)} />
    </>
  );
  const notRecorded = <Bilingual inline texts={both(({ t }) => t('notRecorded'))} />;
  /** "100 ml" in each language; nothing for a product sold without a pack size. */
  const packTexts = (line: InvoiceLine): Text[] => {
    const { packQuantity, packUnit } = line;
    if (packQuantity === null || packUnit === null) return [];
    return voices.map(({ language, format }) => ({
      language,
      text: `${format.number(packQuantity, 'integer')} ${nameIn(packUnit.names, language) ?? packUnit.code}`,
    }));
  };
  const { seller, buyer, shipTo, totals } = invoice;
  const showVat = vatItemized(invoice.lines);

  return (
    <article
      aria-labelledby="invoice-title"
      className="space-y-6 rounded-xl border bg-card p-4 md:p-6 print:space-y-4 print:rounded-none print:border-0 print:p-0"
    >
      <header className="flex flex-wrap items-start justify-between gap-4 border-b pb-4">
        <h2 id="invoice-title" className="text-h2">
          {label(({ t }) => t('title'))}
        </h2>
        <dl className="min-w-64">
          <Row label={label(({ t }) => t('number'))}>
            <span dir="ltr" className="font-medium">
              {invoice.number}
            </span>
          </Row>
          <Row label={label(({ t }) => t('date'))}>
            <Bilingual
              texts={both(({ format }) => format.dateTime(new Date(invoice.deliveredAt), 'short'))}
            />
          </Row>
          <Row label={label(({ t }) => t('orderDate'))}>
            <Bilingual
              texts={both(({ format }) => format.dateTime(new Date(invoice.placedAt), 'short'))}
            />
          </Row>
          <Row label={label(({ t }) => t('paymentMethod'))}>
            <Bilingual texts={both(({ t }) => t(`paymentMethods.${invoice.paymentMethod}`))} />
          </Row>
        </dl>
      </header>

      <div className="grid gap-6 sm:grid-cols-2 print:grid-cols-2">
        <section aria-labelledby="invoice-seller" className="space-y-2">
          <h3 id="invoice-seller" className="text-h3">
            {label(({ t }) => t('seller'))}
          </h3>
          <dl className="divide-y">
            <Row label={label(({ t }) => t('legalName'))}>
              {seller.legalName === null ? notRecorded : <span dir="auto">{seller.legalName}</span>}
            </Row>
            <Row label={label(({ t }) => t('tradeName'))}>
              <span dir="auto">{seller.storeName}</span>
            </Row>
            <Row label={label(({ t }) => t('commercialRegister'))}>
              {seller.commercialRegisterNumber === null ? (
                notRecorded
              ) : (
                <span dir="ltr">{seller.commercialRegisterNumber}</span>
              )}
            </Row>
            <Row label={label(({ t }) => t('taxNumber'))}>
              {seller.taxNumber === null ? notRecorded : <span dir="ltr">{seller.taxNumber}</span>}
            </Row>
            <Row label={label(({ t }) => t('address'))}>
              {seller.address === null ? notRecorded : place(seller.address)}
            </Row>
          </dl>
        </section>

        <section aria-labelledby="invoice-buyer" className="space-y-2">
          <h3 id="invoice-buyer" className="text-h3">
            {label(({ t }) => t('buyer'))}
          </h3>
          <dl className="divide-y">
            <Row label={label(({ t }) => t('legalName'))}>
              <span dir="auto">{buyer.name}</span>
            </Row>
            {buyer.taxNumber !== null && (
              <Row label={label(({ t }) => t('taxNumber'))}>
                <span dir="ltr">{buyer.taxNumber}</span>
              </Row>
            )}
            <Row label={label(({ t }) => t('deliveredTo'))}>{place(shipTo)}</Row>
            <Row label={label(({ t }) => t('receivedBy'))}>
              <span dir="auto">{shipTo.contactName}</span> · <span dir="ltr">{shipTo.phone}</span>
            </Row>
          </dl>
        </section>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-body-sm">
          <thead>
            <tr className="border-b align-bottom">
              <th scope="col" className="py-2 pe-3 text-start text-label">
                #
              </th>
              <th scope="col" className="py-2 pe-3 text-start text-label">
                {label(({ t }) => t('item'))}
              </th>
              <th scope="col" className="py-2 pe-3 text-start text-label">
                {label(({ t }) => t('pack'))}
              </th>
              <th scope="col" className="py-2 pe-3 text-end text-label">
                {label(({ t }) => t('quantity'), 'end')}
              </th>
              <th scope="col" className="py-2 pe-3 text-end text-label">
                {label(({ t }) => t('unitPrice'), 'end')}
              </th>
              {showVat && (
                <>
                  <th scope="col" className="py-2 pe-3 text-end text-label">
                    {label(({ t }) => t('vatPercent'), 'end')}
                  </th>
                  <th scope="col" className="py-2 pe-3 text-end text-label">
                    {label(({ t }) => t('vatAmount'), 'end')}
                  </th>
                </>
              )}
              <th scope="col" className="py-2 text-end text-label">
                {label(({ t }) => t('amount'), 'end')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {invoice.lines.map((line) => (
              <tr key={line.position} className="break-inside-avoid align-top">
                <td className="py-2 pe-3">{line.position}</td>
                <td className="py-2 pe-3">
                  <span className="font-medium">
                    <Bilingual texts={names(line.productNames, line.productId)} />
                  </span>
                  {line.itemCode !== null && (
                    <span className="mt-1 block text-muted-foreground">
                      <Bilingual inline texts={both(({ t }) => t('barcode'))} />{' '}
                      <span dir="ltr" className="text-code">
                        {line.itemCode}
                      </span>
                    </span>
                  )}
                </td>
                <td className="py-2 pe-3">
                  <Bilingual texts={packTexts(line)} />
                </td>
                <td className="py-2 pe-3 text-end">
                  <bdi>{line.quantity}</bdi>
                </td>
                <td className="py-2 pe-3 text-end">
                  <bdi>{price(line.unitPrice, locale)}</bdi>
                </td>
                {showVat && (
                  <>
                    <td className="py-2 pe-3 text-end">
                      <bdi>{line.vatPercent === null ? '—' : percent(line.vatPercent, locale)}</bdi>
                    </td>
                    <td className="py-2 pe-3 text-end">
                      <bdi>{line.vatAmount === null ? '—' : price(line.vatAmount, locale)}</bdi>
                    </td>
                  </>
                )}
                <td className="py-2 text-end">
                  <bdi>{price(line.lineTotal, locale)}</bdi>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <dl className="ms-auto w-full max-w-sm break-inside-avoid border-t pt-2">
        <Row label={label(({ t }) => t('linesTotal'))}>
          <bdi>{price(totals.linesTotal, locale)}</bdi>
        </Row>
        {showVat && (
          <Row label={label(({ t }) => t('vatTotal'))}>
            <bdi>{price(totals.vatTotal, locale)}</bdi>
          </Row>
        )}
        <Row label={label(({ t }) => t('deliveryFee'))}>
          <bdi>{price(totals.deliveryFee, locale)}</bdi>
        </Row>
        {!isZeroAmount(totals.roundingAmount) && (
          <Row label={label(({ t }) => t('rounding'))}>
            <bdi>{price(totals.roundingAmount, locale)}</bdi>
          </Row>
        )}
        <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 border-t py-2 text-title">
          <dt>{label(({ t }) => t('totalDue'))}</dt>
          <dd>
            <bdi>{price(totals.totalDue, locale)}</bdi>
          </dd>
        </div>
      </dl>

      <footer className="break-inside-avoid border-t pt-4 text-body-sm">
        <Bilingual
          texts={both(({ t, format }) =>
            t('returns', {
              count: invoice.claimWindowDays,
              n: format.number(invoice.claimWindowDays, 'integer'),
            }),
          )}
        />
      </footer>
    </article>
  );
}

/** Above the invoice on screen only: the way back to the order and the print button. */
export async function InvoiceToolbar({ backHref, number }: { backHref: string; number: string }) {
  const t = await getTranslations('invoice');
  return (
    <div className="space-y-3 print:hidden">
      <p className="text-body-sm">
        <Link href={backHref} className="text-primary underline-offset-4 hover:underline">
          {t('back', { number })}
        </Link>
      </p>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-body-sm text-muted-foreground">{t('screenNote')}</p>
        <PrintButton label={t('print')} />
      </div>
    </div>
  );
}
