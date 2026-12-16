'use server';

import { hasLocale } from 'next-intl';
import { revalidatePath } from 'next/cache';
import { redirect } from '@/i18n/navigation';
import { type Locale, routing } from '@/i18n/routing';
import { unwrap } from '@/lib/api/problem';
import { serverApi } from '@/lib/api/server';
import { failed, type FormStatus, renameFieldErrors, text } from '@/lib/forms';
import { isIdempotencyKey, orderPath, type PaymentMethod } from '@/lib/orders/forms';
import { organizationPath } from '@/lib/organizations/forms';
import { SELLER_AREA_PATH } from '@/lib/seller/forms';
import {
  acceptBody,
  type AnswerItem,
  quoteRequestBody,
  quoteRequestFieldNames,
  reasonBody,
  sentRequestHref,
  submitFieldNames,
  submitQuoteBody,
} from './forms';

const asLocale = (locale: string): Locale =>
  hasLocale(routing.locales, locale) ? locale : routing.defaultLocale;

/** The organization's pages (requests, orders, cart) show fresh data after a change. */
const refreshOrganization = (lang: Locale, organizationId: string) => {
  revalidatePath(`/${lang}${organizationPath(organizationId)}`, 'layout');
};

/** The store's pages show fresh data after its team answered. */
const refreshSellerArea = (lang: Locale) => {
  revalidatePath(`/${lang}${SELLER_AREA_PATH}`, 'layout');
};

/**
 * What a failed form keeps: every field as sent, a field sent several times (the products and
 * stores ticked) joined with commas. React's own fields (`$ACTION_…`) stay out.
 */
const keptValues = (formData: FormData): Record<string, string> => {
  const values: Record<string, string> = {};
  for (const key of new Set(formData.keys())) {
    if (key.startsWith('$')) continue;
    values[key] = formData
      .getAll(key)
      .filter((value): value is string => typeof value === 'string')
      .join(',');
  }
  return values;
};

// The buyer

/**
 * Sends the request to the stores ticked, for the address chosen. Lands on the request, which
 * says it went out; on failure the form shows each problem next to its product or store.
 */
export async function requestQuotes(
  locale: string,
  organizationId: string,
  _previous: FormStatus,
  formData: FormData,
): Promise<FormStatus> {
  const lang = asLocale(locale);
  const body = quoteRequestBody(formData);
  let requestId: string;
  try {
    const api = await serverApi({ lang });
    const request = await unwrap(
      api.POST('/v1/organizations/{organizationId}/quote-requests', {
        params: { path: { organizationId } },
        body,
      }),
    );
    requestId = request.id;
  } catch (error) {
    const status = failed(error, keptValues(formData));
    return status.status === 'error'
      ? { ...status, fields: renameFieldErrors(status.fields, quoteRequestFieldNames(body)) }
      : status;
  }
  refreshOrganization(lang, organizationId);
  return redirect({ href: sentRequestHref(organizationId, requestId), locale: lang });
}

/** Closes the request: the quotes still waiting are cancelled, and the stores are told. */
export async function cancelQuoteRequest(
  locale: string,
  organizationId: string,
  requestId: string,
  version: number,
): Promise<FormStatus> {
  const lang = asLocale(locale);
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.POST('/v1/organizations/{organizationId}/quote-requests/{requestId}/cancel', {
        params: { path: { organizationId, requestId } },
        body: { version },
      }),
    );
  } catch (error) {
    return failed(error, {});
  }
  refreshOrganization(lang, organizationId);
  return { status: 'success' };
}

/**
 * Turns the quote into an order at its prices, paid the way chosen. The key comes with the form
 * as it was rendered, so a second click places nothing twice. Lands on the new order.
 */
export async function acceptQuote(
  locale: string,
  organizationId: string,
  quoteId: string,
  version: number,
  methods: readonly PaymentMethod[],
  _previous: FormStatus,
  formData: FormData,
): Promise<FormStatus> {
  const lang = asLocale(locale);
  const key = formData.get('idempotencyKey');
  let orderId: string;
  try {
    const api = await serverApi({ lang });
    const accepted = await unwrap(
      api.POST('/v1/organizations/{organizationId}/quotes/{quoteId}/accept', {
        params: {
          path: { organizationId, quoteId },
          header: { 'Idempotency-Key': isIdempotencyKey(key) ? key : crypto.randomUUID() },
        },
        body: acceptBody(formData, version, methods),
      }),
    );
    orderId = accepted.orderId;
  } catch (error) {
    // The quote or the stock may have changed under the buyer: the page shows it again.
    refreshOrganization(lang, organizationId);
    return failed(error, { paymentMethod: text(formData, 'paymentMethod') });
  }
  refreshOrganization(lang, organizationId);
  return redirect({ href: orderPath(organizationId, orderId), locale: lang });
}

/** Turns a store's prices down; the reason is optional and the store reads it. */
export async function rejectQuote(
  locale: string,
  organizationId: string,
  quoteId: string,
  version: number,
  _previous: FormStatus<{ reason: string }>,
  formData: FormData,
): Promise<FormStatus<{ reason: string }>> {
  const lang = asLocale(locale);
  const values = { reason: text(formData, 'reason') };
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.POST('/v1/organizations/{organizationId}/quotes/{quoteId}/reject', {
        params: { path: { organizationId, quoteId } },
        body: reasonBody(version, values.reason),
      }),
    );
  } catch (error) {
    return failed(error, values);
  }
  refreshOrganization(lang, organizationId);
  return { status: 'success' };
}

// The store's team

/**
 * Sends the store's prices, or new ones while the buyer has not decided (a new revision). On
 * failure each problem shows next to the item it is about.
 */
export async function submitQuote(
  locale: string,
  sellerId: string,
  quoteId: string,
  version: number,
  items: readonly AnswerItem[],
  _previous: FormStatus,
  formData: FormData,
): Promise<FormStatus> {
  const lang = asLocale(locale);
  const body = submitQuoteBody(formData, items, version);
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.POST('/v1/sellers/{sellerId}/quotes/{quoteId}/submit', {
        params: { path: { sellerId, quoteId } },
        body,
      }),
    );
  } catch (error) {
    const status = failed(error, keptValues(formData));
    return status.status === 'error'
      ? { ...status, fields: renameFieldErrors(status.fields, submitFieldNames(body.lines)) }
      : status;
  }
  refreshSellerArea(lang);
  return { status: 'success' };
}

/** Says the store will not quote, with an optional reason the buyer reads. */
export async function declineQuote(
  locale: string,
  sellerId: string,
  quoteId: string,
  version: number,
  _previous: FormStatus<{ reason: string }>,
  formData: FormData,
): Promise<FormStatus<{ reason: string }>> {
  const lang = asLocale(locale);
  const values = { reason: text(formData, 'reason') };
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.POST('/v1/sellers/{sellerId}/quotes/{quoteId}/decline', {
        params: { path: { sellerId, quoteId } },
        body: reasonBody(version, values.reason),
      }),
    );
  } catch (error) {
    return failed(error, values);
  }
  refreshSellerArea(lang);
  return { status: 'success' };
}

/** Takes the store's prices back before the buyer decides. */
export async function withdrawQuote(
  locale: string,
  sellerId: string,
  quoteId: string,
  version: number,
): Promise<FormStatus> {
  const lang = asLocale(locale);
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.POST('/v1/sellers/{sellerId}/quotes/{quoteId}/withdraw', {
        params: { path: { sellerId, quoteId } },
        body: { version },
      }),
    );
  } catch (error) {
    return failed(error, {});
  }
  refreshSellerArea(lang);
  return { status: 'success' };
}
