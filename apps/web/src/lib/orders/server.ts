import 'server-only';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import type { Locale } from '@/i18n/routing';
import { orSignIn, signedInApi } from '@/lib/account/server';
import { isApiError, unwrap } from '@/lib/api/problem';
import type { components } from '@/lib/api/schema';
import { serverApi } from '@/lib/api/server';
import type { Organization } from '@/lib/organizations/server';
import {
  CART_ENTRY_PATH,
  cartPath,
  invoicePath,
  type OrderFilter,
  orderPath,
  ordersPath,
} from './forms';

export type Cart = components['schemas']['Cart'];
export type CartGroup = components['schemas']['CartGroup'];
export type CartLine = components['schemas']['CartLine'];
export type Invoice = components['schemas']['OrderInvoice'];
export type InvoiceLine = components['schemas']['OrderInvoiceLine'];
export type Order = components['schemas']['Order'];
export type OrderSummary = components['schemas']['OrderSummary'];
export type Payment = components['schemas']['Payment'];
export type PaymentProof = components['schemas']['PaymentProof'];

const organizationParams = (organizationId: string) => ({ params: { path: { organizationId } } });
const orderParams = (organizationId: string, orderId: string) => ({
  params: { path: { organizationId, orderId } },
});

/** The organizations the signed-in person orders for; one request per render. */
const myOrganizations = cache(async (locale: Locale): Promise<Organization[]> => {
  const api = await serverApi({ lang: locale });
  const { organizations } = await unwrap(api.GET('/v1/organizations'));
  return organizations;
});

/** For the cart's door: visitors are sent to sign in and back. */
export async function loadMyOrganizations(locale: Locale): Promise<Organization[]> {
  await signedInApi(locale, CART_ENTRY_PATH);
  return orSignIn(locale, CART_ENTRY_PATH, myOrganizations(locale));
}

/**
 * For a product page that a signed-in person reads: where they could put an offer in a cart. The
 * API's refusal (a token it no longer accepts) only hides the cart forms.
 */
export async function organizationsToOrderFor(locale: Locale): Promise<Organization[]> {
  try {
    return await myOrganizations(locale);
  } catch {
    return [];
  }
}

/** Turns the API's 404 (another organization's order, or none) into the not-found page. */
async function orNotFound<T>(call: Promise<T>): Promise<T> {
  try {
    return await call;
  } catch (error) {
    if (isApiError(error) && error.problem.status === 404) notFound();
    throw error;
  }
}

/**
 * For an invoice page: the API's 404 (another organization's or store's order, or none) and its
 * 409 for an order that has no invoice (not delivered yet, or never) both show the not-found page.
 */
export async function invoiceOrNotFound<T>(call: Promise<T>): Promise<T> {
  try {
    return await call;
  } catch (error) {
    if (
      isApiError(error) &&
      (error.problem.status === 404 || error.problem.code === 'orders.invoice_not_available')
    ) {
      notFound();
    }
    throw error;
  }
}

/** The person's cart in the organization; an empty one (`id: null`) before its first use. */
export async function loadCart(locale: Locale, organizationId: string): Promise<Cart> {
  const path = cartPath(organizationId);
  const api = await signedInApi(locale, path);
  return orSignIn(
    locale,
    path,
    unwrap(api.GET('/v1/organizations/{organizationId}/cart', organizationParams(organizationId))),
  );
}

export async function loadOrders(
  locale: Locale,
  organizationId: string,
  filter: OrderFilter,
): Promise<{ items: OrderSummary[]; nextCursor: string | null }> {
  const path = ordersPath(organizationId);
  const api = await signedInApi(locale, path);
  return orSignIn(
    locale,
    path,
    unwrap(
      api.GET('/v1/organizations/{organizationId}/orders', {
        params: {
          path: { organizationId },
          query: {
            ...(filter.status !== undefined && { status: filter.status }),
            ...(filter.cursor !== undefined && { cursor: filter.cursor }),
          },
        },
      }),
    ),
  );
}

export const loadOrder = cache(
  async (locale: Locale, organizationId: string, orderId: string): Promise<Order> => {
    const path = orderPath(organizationId, orderId);
    const api = await signedInApi(locale, path);
    return orSignIn(
      locale,
      path,
      orNotFound(
        unwrap(
          api.GET(
            '/v1/organizations/{organizationId}/orders/{orderId}',
            orderParams(organizationId, orderId),
          ),
        ),
      ),
    );
  },
);

/** The order's payment: how it is paid, where an InstaPay transfer goes and the proofs sent. */
export async function loadOrderPayment(
  locale: Locale,
  organizationId: string,
  orderId: string,
): Promise<Payment> {
  const path = orderPath(organizationId, orderId);
  const api = await signedInApi(locale, path);
  return orSignIn(
    locale,
    path,
    orNotFound(
      unwrap(
        api.GET(
          '/v1/organizations/{organizationId}/orders/{orderId}/payment',
          orderParams(organizationId, orderId),
        ),
      ),
    ),
  );
}

/** The order's invoice, once it is delivered. */
export const loadInvoice = cache(
  async (locale: Locale, organizationId: string, orderId: string): Promise<Invoice> => {
    const path = invoicePath(organizationId, orderId);
    const api = await signedInApi(locale, path);
    return orSignIn(
      locale,
      path,
      invoiceOrNotFound(
        unwrap(
          api.GET(
            '/v1/organizations/{organizationId}/orders/{orderId}/invoice',
            orderParams(organizationId, orderId),
          ),
        ),
      ),
    );
  },
);
