'use server';

import { hasLocale } from 'next-intl';
import { revalidatePath } from 'next/cache';
import { type Locale, routing } from '@/i18n/routing';
import { adminPath } from '@/lib/admin/forms';
import { unwrap } from '@/lib/api/problem';
import { serverApi } from '@/lib/api/server';
import { failed, type FormStatus, textValues } from '@/lib/forms';
import { RECEIPT_FIELDS, receiptBody, type ReceiptValues } from './forms';

const asLocale = (locale: string): Locale =>
  hasLocale(routing.locales, locale) ? locale : routing.defaultLocale;

/**
 * Records a delivery into an offer of the platform's store. The form stays on the page and
 * shows the count and the average cost the offer has now; the receipt log below refreshes.
 */
export async function recordReceipt(
  locale: string,
  _previous: FormStatus<ReceiptValues>,
  formData: FormData,
): Promise<FormStatus<ReceiptValues>> {
  const lang = asLocale(locale);
  const values = textValues(formData, RECEIPT_FIELDS);
  try {
    const api = await serverApi({ lang });
    const { offer } = await unwrap(
      api.POST('/v1/admin/stock-receipts', { body: receiptBody(values) }),
    );
    revalidatePath(`/${lang}${adminPath()}`, 'layout');
    return {
      status: 'success',
      values: {
        offerId: offer.id,
        onHandAfter: String(offer.stock.onHand),
        averageCostAfter: offer.stock.averageCost ?? '',
      },
    };
  } catch (error) {
    return failed(error, values);
  }
}
