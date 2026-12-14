'use server';

import { hasLocale } from 'next-intl';
import { cookies, headers } from 'next/headers';
import { redirect } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { SECURE_COOKIES } from '@/lib/env';
import { isRegionCode, REGION_COOKIE, regionCookieOptions, returnTarget } from './cookie';
import { loadRegions } from './server';

/**
 * The governorate picker's form: keeps the choice in a cookie (an empty choice clears it) and
 * sends the browser back to the page it came from, which then renders for that governorate.
 * A code the API does not list is ignored. The picker binds the page's locale as the first
 * argument (see serverApi).
 */
export async function chooseRegion(locale: string, formData: FormData): Promise<void> {
  const lang = hasLocale(routing.locales, locale) ? locale : routing.defaultLocale;
  const choice = formData.get('region');
  const jar = await cookies();
  if (choice === null || choice === '') {
    jar.delete(REGION_COOKIE);
  } else if (typeof choice === 'string' && isRegionCode(choice)) {
    const known = (await loadRegions(lang)).some((region) => region.code === choice);
    if (!known) return;
    jar.set(REGION_COOKIE, choice, regionCookieOptions(SECURE_COOKIES));
  } else {
    return;
  }
  const target = returnTarget((await headers()).get('referer'), lang);
  redirect({ href: target.href, locale: target.locale });
}
