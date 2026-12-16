import 'server-only';
import type { Locale } from '@/i18n/routing';
import { orSignIn } from '@/lib/account/server';
import { requireStaff } from '@/lib/admin/server';
import { unwrap } from '@/lib/api/problem';
import { serverApi } from '@/lib/api/server';
import type { Seller, SellerOffer } from '@/lib/sellers/forms';
import { type ReceiptFilter, type StockReceipt, stockPath } from './forms';

export interface ReceiptPage {
  readonly receipts: StockReceipt[];
  readonly nextCursor: string | null;
}

/** One page of the receipts, newest first. */
export async function loadReceipts(locale: Locale, filter: ReceiptFilter): Promise<ReceiptPage> {
  const path = stockPath();
  await requireStaff(locale, path);
  const api = await serverApi({ lang: locale });
  return orSignIn(
    locale,
    path,
    unwrap(api.GET('/v1/admin/stock-receipts', { params: { query: filter } })),
  );
}

/**
 * The platform's own store, the one receipts go into; absent until an admin creates it. The
 * sellers list has no flag filter, so this walks the pages (a handful of sellers at launch).
 */
export async function loadPlatformSeller(locale: Locale): Promise<Seller | undefined> {
  const api = await serverApi({ lang: locale });
  let cursor: string | undefined;
  for (let page = 0; page < 10; page += 1) {
    const result = await unwrap(
      api.GET('/v1/admin/sellers', {
        params: { query: { limit: 100, ...(cursor !== undefined && { cursor }) } },
      }),
    );
    const platform = result.sellers.find((seller) => seller.isPlatform);
    if (platform !== undefined) return platform;
    if (result.nextCursor === null) return undefined;
    cursor = result.nextCursor;
  }
  return undefined;
}

/** The store's offers that can still take stock: every one that is not withdrawn, newest first. */
export async function loadPlatformOffers(locale: Locale, sellerId: string): Promise<SellerOffer[]> {
  const api = await serverApi({ lang: locale });
  const offers: SellerOffer[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 5; page += 1) {
    // `/v1/admin/offers` is what operations staff may read; the seller's own admin routes are admin-only.
    const result = await unwrap(
      api.GET('/v1/admin/offers', {
        params: { query: { sellerId, limit: 100, ...(cursor !== undefined && { cursor }) } },
      }),
    );
    offers.push(...result.offers.filter((offer) => offer.status !== 'withdrawn'));
    if (result.nextCursor === null) break;
    cursor = result.nextCursor;
  }
  return offers;
}
