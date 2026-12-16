import 'server-only';
import { notFound } from 'next/navigation';
import type { Locale } from '@/i18n/routing';
import { orSignIn, signedInApi } from '@/lib/account/server';
import { requireStaff } from '@/lib/admin/server';
import { isApiError, unwrap } from '@/lib/api/problem';
import { serverApi } from '@/lib/api/server';
import {
  deskReportsPath,
  myReportsPath,
  type ReportPeriod,
  type SalesReport,
  TOP_PRODUCTS,
  type TopProducts,
} from './forms';

export interface StoreReport {
  readonly sales: SalesReport;
  readonly products: TopProducts;
}

/** Turns the API's 404 (a store the reader is not on, or none) into the not-found page. */
async function orNotFound<T>(call: Promise<T>): Promise<T> {
  try {
    return await call;
  } catch (error) {
    if (isApiError(error) && error.problem.status === 404) notFound();
    throw error;
  }
}

/** The store's sales and best sellers over a period, for its team. */
export async function loadMyReport(
  locale: Locale,
  sellerId: string,
  period: ReportPeriod,
): Promise<StoreReport> {
  const path = myReportsPath(sellerId);
  const api = await signedInApi(locale, path);
  const load = async (): Promise<StoreReport> => {
    const [sales, products] = await Promise.all([
      unwrap(
        api.GET('/v1/sellers/{sellerId}/reports/sales', {
          params: { path: { sellerId }, query: period },
        }),
      ),
      unwrap(
        api.GET('/v1/sellers/{sellerId}/reports/products', {
          params: { path: { sellerId }, query: { ...period, limit: TOP_PRODUCTS } },
        }),
      ),
    ]);
    return { sales, products };
  };
  return orSignIn(locale, path, orNotFound(load()));
}

/** A store's sales and best sellers over a period, for staff. */
export async function loadDeskReport(
  locale: Locale,
  sellerId: string,
  period: ReportPeriod,
): Promise<StoreReport> {
  const path = deskReportsPath(sellerId);
  await requireStaff(locale, path);
  const api = await serverApi({ lang: locale });
  const load = async (): Promise<StoreReport> => {
    const [sales, products] = await Promise.all([
      unwrap(
        api.GET('/v1/admin/sellers/{sellerId}/reports/sales', {
          params: { path: { sellerId }, query: period },
        }),
      ),
      unwrap(
        api.GET('/v1/admin/sellers/{sellerId}/reports/products', {
          params: { path: { sellerId }, query: { ...period, limit: TOP_PRODUCTS } },
        }),
      ),
    ]);
    return { sales, products };
  };
  return orSignIn(locale, path, orNotFound(load()));
}
