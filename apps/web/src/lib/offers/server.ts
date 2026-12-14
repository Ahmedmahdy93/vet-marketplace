import 'server-only';
import type { Locale } from '@/i18n/routing';
import { unwrap } from '@/lib/api/problem';
import type { components } from '@/lib/api/schema';
import { serverApi } from '@/lib/api/server';

export type Offer = components['schemas']['Offer'];

/**
 * The offers on a product, ranked by the API (in stock, lowest price, seller rating). With a
 * governorate, only sellers that deliver there, each with its delivery mode and fee.
 */
export async function loadOffers(
  locale: Locale,
  productId: string,
  regionCode?: string,
): Promise<Offer[]> {
  const api = await serverApi({ lang: locale });
  const { offers } = await unwrap(
    api.GET('/v1/offers', {
      params: { query: { productId, ...(regionCode !== undefined && { regionCode }) } },
    }),
  );
  return offers;
}
