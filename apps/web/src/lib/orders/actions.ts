'use server';

import { hasLocale } from 'next-intl';
import { revalidatePath } from 'next/cache';
import { redirect } from '@/i18n/navigation';
import { type Locale, routing } from '@/i18n/routing';
import { unwrap } from '@/lib/api/problem';
import { serverApi } from '@/lib/api/server';
import { failed, type FormStatus, text } from '@/lib/forms';
import { organizationPath, versionFrom } from '@/lib/organizations/forms';
import type { UploadRequest } from '@/lib/uploads/request';
import { requestUpload } from '@/lib/uploads/server';
import {
  type AddToCartValues,
  cancelBody,
  checkoutBody,
  isIdempotencyKey,
  MAX_PROOF_BYTES,
  orderPath,
  placedHref,
  PROOF_TYPES,
  proofBody,
  type ProofValues,
  quantityFrom,
  reorderedHref,
} from './forms';

const asLocale = (locale: string): Locale =>
  hasLocale(routing.locales, locale) ? locale : routing.defaultLocale;

const organizationParams = (organizationId: string) => ({ params: { path: { organizationId } } });
const orderParams = (organizationId: string, orderId: string) => ({
  params: { path: { organizationId, orderId } },
});

/** The organization's pages (cart, orders, the order) show fresh data after a change. */
const refresh = (lang: Locale, organizationId: string) => {
  revalidatePath(`/${lang}${organizationPath(organizationId)}`, 'layout');
};

/** A key the form carried; a fresh one when it is missing, so the API never sees an invalid one. */
const idempotencyKeyFrom = (formData: FormData): string => {
  const key = formData.get('idempotencyKey');
  return isIdempotencyKey(key) ? key : crypto.randomUUID();
};

/**
 * Puts packs of an offer in the person's cart for the organization chosen on the product page,
 * at today's price for the quantity. The form stays on the page and links to the cart.
 */
export async function addToCart(
  locale: string,
  offerId: string,
  _previous: FormStatus<AddToCartValues>,
  formData: FormData,
): Promise<FormStatus<AddToCartValues>> {
  const lang = asLocale(locale);
  const values: AddToCartValues = {
    organizationId: text(formData, 'organizationId'),
    quantity: text(formData, 'quantity'),
  };
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.POST('/v1/organizations/{organizationId}/cart/items', {
        ...organizationParams(values.organizationId),
        body: { offerId, quantity: quantityFrom(values.quantity) },
      }),
    );
  } catch (error) {
    return failed(error, values);
  }
  refresh(lang, values.organizationId);
  return { status: 'success', values };
}

/** Delivers the cart to another of the organization's addresses. */
export async function setCartAddress(
  locale: string,
  organizationId: string,
  _previous: FormStatus,
  formData: FormData,
): Promise<FormStatus> {
  const lang = asLocale(locale);
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.PUT('/v1/organizations/{organizationId}/cart/address', {
        ...organizationParams(organizationId),
        body: { addressId: text(formData, 'addressId') },
      }),
    );
  } catch (error) {
    return failed(error, {});
  }
  refresh(lang, organizationId);
  return { status: 'success' };
}

/** A line's new quantity, at the offer's price for it (tiers included). */
export async function changeQuantity(
  locale: string,
  organizationId: string,
  lineId: string,
  _previous: FormStatus<{ quantity: string }>,
  formData: FormData,
): Promise<FormStatus<{ quantity: string }>> {
  const lang = asLocale(locale);
  const values = { quantity: text(formData, 'quantity') };
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.PUT('/v1/organizations/{organizationId}/cart/items/{lineId}', {
        params: { path: { organizationId, lineId } },
        body: { quantity: quantityFrom(values.quantity) },
      }),
    );
  } catch (error) {
    return failed(error, values);
  }
  refresh(lang, organizationId);
  return { status: 'success', values };
}

export async function removeLine(
  locale: string,
  organizationId: string,
  lineId: string,
): Promise<FormStatus> {
  const lang = asLocale(locale);
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.DELETE('/v1/organizations/{organizationId}/cart/items/{lineId}', {
        params: { path: { organizationId, lineId } },
      }),
    );
  } catch (error) {
    return failed(error, {});
  }
  refresh(lang, organizationId);
  return { status: 'success' };
}

/**
 * Agrees to today's prices of the lines the page showed as changed, each with the price shown: a
 * price that moved again since stays unconfirmed and shows once more.
 */
export async function confirmPrices(
  locale: string,
  organizationId: string,
  lines: readonly { lineId: string; unitPrice: string }[],
): Promise<FormStatus> {
  const lang = asLocale(locale);
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.POST('/v1/organizations/{organizationId}/cart/confirm-prices', {
        ...organizationParams(organizationId),
        body: { lines: [...lines] },
      }),
    );
  } catch (error) {
    return failed(error, {});
  }
  refresh(lang, organizationId);
  return { status: 'success' };
}

/**
 * Places the cart's orders, one per seller, with the payment method chosen for each. The key
 * comes with the form as it was rendered, so a second click sends the same checkout again and the
 * API answers it once. Lands on the orders, which say what was placed.
 */
export async function placeOrders(
  locale: string,
  organizationId: string,
  sellerIds: readonly string[],
  _previous: FormStatus,
  formData: FormData,
): Promise<FormStatus> {
  const lang = asLocale(locale);
  let checkoutNumber: string;
  try {
    const api = await serverApi({ lang });
    const checkout = await unwrap(
      api.POST('/v1/organizations/{organizationId}/checkout', {
        params: {
          path: { organizationId },
          header: { 'Idempotency-Key': idempotencyKeyFrom(formData) },
        },
        body: checkoutBody(formData, sellerIds),
      }),
    );
    checkoutNumber = checkout.number;
  } catch (error) {
    // The cart may have changed under the buyer: the page shows its issues again.
    refresh(lang, organizationId);
    return failed(error, {});
  }
  refresh(lang, organizationId);
  return redirect({ href: placedHref(organizationId, checkoutNumber), locale: lang });
}

/** Puts a past order's lines back in the cart at today's prices; the cart says what did not come back. */
export async function reorder(
  locale: string,
  organizationId: string,
  orderId: string,
): Promise<FormStatus> {
  const lang = asLocale(locale);
  let note: { added: number; skipped: number };
  try {
    const api = await serverApi({ lang });
    const result = await unwrap(
      api.POST('/v1/organizations/{organizationId}/cart/reorder', {
        ...organizationParams(organizationId),
        body: { orderId },
      }),
    );
    note = { added: result.added.length, skipped: result.skipped.length };
  } catch (error) {
    return failed(error, {});
  }
  refresh(lang, organizationId);
  return redirect({
    href: reorderedHref(organizationId, note.added, note.skipped),
    locale: lang,
  });
}

/** Cancels the order before it ships, with the version the page showed and an optional reason. */
export async function cancelOrder(
  locale: string,
  organizationId: string,
  orderId: string,
  _previous: FormStatus<{ reason: string }>,
  formData: FormData,
): Promise<FormStatus<{ reason: string }>> {
  const lang = asLocale(locale);
  const values = { reason: text(formData, 'reason') };
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.POST('/v1/organizations/{organizationId}/orders/{orderId}/cancel', {
        ...orderParams(organizationId, orderId),
        body: cancelBody(values.reason, versionFrom(formData.get('version'))),
      }),
    );
  } catch (error) {
    return failed(error, values);
  }
  refresh(lang, organizationId);
  return redirect({ href: orderPath(organizationId, orderId), locale: lang });
}

/** A signed policy for the transfer receipt, which the browser sends straight to the bucket. */
export async function requestProofUpload(
  locale: string,
  contentType: string,
  sizeBytes: number,
): Promise<UploadRequest> {
  return requestUpload(
    asLocale(locale),
    'payment_proof',
    PROOF_TYPES,
    MAX_PROOF_BYTES,
    contentType,
    sizeBytes,
  );
}

/**
 * Sends the InstaPay transfer's proof to the store: the reference, the receipt already in the
 * bucket, or both. The key comes with the form, so a second click sends nothing twice.
 */
export async function sendProof(
  locale: string,
  organizationId: string,
  orderId: string,
  _previous: FormStatus<ProofValues>,
  formData: FormData,
): Promise<FormStatus<ProofValues>> {
  const lang = asLocale(locale);
  const values: ProofValues = {
    reference: text(formData, 'reference'),
    uploadKey: text(formData, 'uploadKey'),
  };
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.POST('/v1/organizations/{organizationId}/orders/{orderId}/payment/proofs', {
        params: {
          path: { organizationId, orderId },
          header: { 'Idempotency-Key': idempotencyKeyFrom(formData) },
        },
        body: proofBody(values),
      }),
    );
  } catch (error) {
    return failed(error, values);
  }
  refresh(lang, organizationId);
  return { status: 'success' };
}
