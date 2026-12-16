import 'server-only';
import { cache } from 'react';
import { notFound } from 'next/navigation';
import type { Locale } from '@/i18n/routing';
import { orSignIn, signedInApi } from '@/lib/account/server';
import { requireStaff } from '@/lib/admin/server';
import type { ApiClient } from '@/lib/api/client';
import { isApiError, unwrap } from '@/lib/api/problem';
import type { components } from '@/lib/api/schema';
import { serverApi } from '@/lib/api/server';
import { myInvoicePath, myOrderPath, myOrdersPath, myPaymentsPath } from '@/lib/seller/forms';
import { sellerPath } from '@/lib/sellers/forms';
import {
  deskInvoicePath,
  type DeskOrderFilter,
  deskOrderPath,
  deskOrderQuery,
  deskOrdersPath,
  deskPaymentsPath,
  type PaymentFilter,
  paymentQuery,
} from './forms';
import {
  type Invoice,
  invoiceOrNotFound,
  type Order,
  type OrderSummary,
  type Payment,
} from './server';

export type PaymentMethods = components['schemas']['PaymentMethods'];

export interface OrderPage {
  readonly items: OrderSummary[];
  readonly nextCursor: string | null;
}

export interface PaymentPage {
  readonly items: Payment[];
  readonly nextCursor: string | null;
}

/** Turns the API's 404 (another store's order, or none) into the not-found page. */
async function orNotFound<T>(call: Promise<T>): Promise<T> {
  try {
    return await call;
  } catch (error) {
    if (isApiError(error) && error.problem.status === 404) notFound();
    throw error;
  }
}

async function staffApi(locale: Locale, path: string): Promise<ApiClient> {
  await requireStaff(locale, path);
  return serverApi({ lang: locale });
}

// The store's team

/** The store's orders, newest first, by status and lateness. */
export async function loadMyOrders(
  locale: Locale,
  sellerId: string,
  filter: DeskOrderFilter,
): Promise<OrderPage> {
  const path = myOrdersPath(sellerId);
  const api = await signedInApi(locale, path);
  return orSignIn(
    locale,
    path,
    unwrap(
      api.GET('/v1/sellers/{sellerId}/orders', {
        params: {
          path: { sellerId },
          query: {
            ...(filter.status !== undefined && { status: filter.status }),
            ...(filter.overdue !== undefined && { overdue: filter.overdue }),
            ...(filter.cursor !== undefined && { cursor: filter.cursor }),
          },
        },
      }),
    ),
  );
}

export const loadMyOrder = cache(
  async (locale: Locale, sellerId: string, orderId: string): Promise<Order> => {
    const path = myOrderPath(sellerId, orderId);
    const api = await signedInApi(locale, path);
    return orSignIn(
      locale,
      path,
      orNotFound(
        unwrap(
          api.GET('/v1/sellers/{sellerId}/orders/{orderId}', {
            params: { path: { sellerId, orderId } },
          }),
        ),
      ),
    );
  },
);

/** The order's invoice as the store's team prints it, once the order is delivered. */
export const loadMyInvoice = cache(
  async (locale: Locale, sellerId: string, orderId: string): Promise<Invoice> => {
    const path = myInvoicePath(sellerId, orderId);
    const api = await signedInApi(locale, path);
    return orSignIn(
      locale,
      path,
      invoiceOrNotFound(
        unwrap(
          api.GET('/v1/sellers/{sellerId}/orders/{orderId}/invoice', {
            params: { path: { sellerId, orderId } },
          }),
        ),
      ),
    );
  },
);

export async function loadMyOrderPayment(
  locale: Locale,
  sellerId: string,
  orderId: string,
): Promise<Payment> {
  const path = myOrderPath(sellerId, orderId);
  const api = await signedInApi(locale, path);
  return orSignIn(
    locale,
    path,
    orNotFound(
      unwrap(
        api.GET('/v1/sellers/{sellerId}/orders/{orderId}/payment', {
          params: { path: { sellerId, orderId } },
        }),
      ),
    ),
  );
}

/** The store's payments, newest first. */
export async function loadMyPayments(
  locale: Locale,
  sellerId: string,
  filter: PaymentFilter,
): Promise<PaymentPage> {
  const path = myPaymentsPath(sellerId);
  const api = await signedInApi(locale, path);
  return orSignIn(
    locale,
    path,
    unwrap(
      api.GET('/v1/sellers/{sellerId}/payments', {
        params: {
          path: { sellerId },
          query: {
            ...(filter.status !== undefined && { status: filter.status }),
            ...(filter.method !== undefined && { method: filter.method }),
            ...(filter.proofSubmitted !== undefined && { proofSubmitted: filter.proofSubmitted }),
            ...(filter.cursor !== undefined && { cursor: filter.cursor }),
          },
        },
      }),
    ),
  );
}

/** How buyers pay the store: cash on delivery always, InstaPay once it has an address. */
export async function loadMyPaymentMethods(
  locale: Locale,
  sellerId: string,
): Promise<PaymentMethods> {
  const path = myPaymentsPath(sellerId);
  const api = await signedInApi(locale, path);
  return orSignIn(
    locale,
    path,
    unwrap(api.GET('/v1/sellers/{sellerId}/payment-methods', { params: { path: { sellerId } } })),
  );
}

// Staff

/** The orders desk: every store's orders, newest first, by the filters staff chose. */
export async function loadDeskOrders(locale: Locale, filter: DeskOrderFilter): Promise<OrderPage> {
  const path = deskOrdersPath();
  const api = await staffApi(locale, path);
  return orSignIn(
    locale,
    path,
    unwrap(api.GET('/v1/admin/orders', { params: { query: deskOrderQuery(filter) } })),
  );
}

export const loadDeskOrder = cache(async (locale: Locale, orderId: string): Promise<Order> => {
  const path = deskOrderPath(orderId);
  const api = await staffApi(locale, path);
  return orSignIn(
    locale,
    path,
    orNotFound(unwrap(api.GET('/v1/admin/orders/{orderId}', { params: { path: { orderId } } }))),
  );
});

/** The order's invoice for staff, once the order is delivered. */
export const loadDeskInvoice = cache(async (locale: Locale, orderId: string): Promise<Invoice> => {
  const path = deskInvoicePath(orderId);
  const api = await staffApi(locale, path);
  return orSignIn(
    locale,
    path,
    invoiceOrNotFound(
      unwrap(api.GET('/v1/admin/orders/{orderId}/invoice', { params: { path: { orderId } } })),
    ),
  );
});

export async function loadDeskOrderPayment(locale: Locale, orderId: string): Promise<Payment> {
  const path = deskOrderPath(orderId);
  const api = await staffApi(locale, path);
  return orSignIn(
    locale,
    path,
    orNotFound(
      unwrap(api.GET('/v1/admin/orders/{orderId}/payment', { params: { path: { orderId } } })),
    ),
  );
}

/** The payments desk: every payment, newest first, by the filters staff chose. */
export async function loadDeskPayments(
  locale: Locale,
  filter: PaymentFilter,
): Promise<PaymentPage> {
  const path = deskPaymentsPath();
  const api = await staffApi(locale, path);
  return orSignIn(
    locale,
    path,
    unwrap(api.GET('/v1/admin/payments', { params: { query: paymentQuery(filter) } })),
  );
}

/** A store's payment methods as staff see them, the platform's own store's included. */
export async function loadSellerPaymentMethods(
  locale: Locale,
  sellerId: string,
): Promise<PaymentMethods> {
  const path = sellerPath(sellerId);
  const api = await staffApi(locale, path);
  return orSignIn(
    locale,
    path,
    unwrap(
      api.GET('/v1/admin/sellers/{sellerId}/payment-methods', { params: { path: { sellerId } } }),
    ),
  );
}
