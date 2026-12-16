import 'server-only';
import { cookies } from 'next/headers';
import { cache } from 'react';
import type { Locale } from '@/i18n/routing';
import { unwrap } from '@/lib/api/problem';
import type { components } from '@/lib/api/schema';
import { serverApi } from '@/lib/api/server';
import { isRegionCode, REGION_COOKIE } from './cookie';

export type Region = components['schemas']['Region'];

/** The 27 governorates in the page's language, as the API orders them; one call per render. */
export const loadRegions = cache(async (locale: Locale): Promise<Region[]> => {
  const api = await serverApi({ lang: locale });
  const { regions } = await unwrap(api.GET('/v1/regions'));
  return regions;
});

/**
 * The buyer's governorate from the cookie, when it names a governorate the API still lists;
 * otherwise the storefront shows all of Egypt. One lookup per render.
 */
export const currentRegion = cache(async (locale: Locale): Promise<Region | undefined> => {
  const code = (await cookies()).get(REGION_COOKIE)?.value;
  if (!isRegionCode(code)) return undefined;
  return (await loadRegions(locale)).find((region) => region.code === code);
});
