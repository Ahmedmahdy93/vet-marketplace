import 'server-only';
import { hasLocale } from 'next-intl';
import { NextResponse } from 'next/server';
import { routing } from '@/i18n/routing';
import { isStaff } from '@/lib/admin/forms';
import type { ApiClient } from '@/lib/api/client';
import { isApiError, unwrap } from '@/lib/api/problem';
import { serverApi } from '@/lib/api/server';
import { currentClaims } from '@/lib/auth/server';

type FileUrlCall = (
  api: ApiClient,
) => Promise<{ data?: { url: string }; error?: unknown; response: Response }>;

/**
 * Sends a person to a private file's short-lived download link (a payment proof's receipt, a
 * claim's photo); the file itself never passes through the web app. The API decides who may see
 * it (the buyer's members, the store's team, staff); when no link can be made, the person lands
 * back on the page the link was on.
 */
export async function proofFileResponse(
  locale: string,
  fallbackPath: string,
  call: FileUrlCall,
  audience: 'account' | 'staff',
): Promise<Response> {
  const lang = hasLocale(routing.locales, locale) ? locale : routing.defaultLocale;
  const claims = await currentClaims();
  if (claims === undefined || (audience === 'staff' && !isStaff(claims.roles))) {
    return new NextResponse(null, { status: 404 });
  }
  try {
    // No retries: a person is waiting on the click, and can click again.
    const api = await serverApi({ lang, retries: 0 });
    const { url } = await unwrap(call(api));
    return NextResponse.redirect(url, 302);
  } catch (error) {
    if (!isApiError(error)) throw error;
    return new NextResponse(null, {
      status: 303,
      headers: { location: `/${lang}${fallbackPath}` },
    });
  }
}
