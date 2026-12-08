import 'server-only';
import { hasLocale } from 'next-intl';
import { NextResponse } from 'next/server';
import { type Locale, routing } from '@/i18n/routing';
import { isStaff } from '@/lib/admin/forms';
import type { ApiClient } from '@/lib/api/client';
import { serverApi } from '@/lib/api/server';
import { currentClaims } from '@/lib/auth/server';

type ExportCall = (api: ApiClient) => Promise<{
  data?: ReadableStream<Uint8Array> | null | undefined;
  response: Response;
}>;

/**
 * Streams a CSV the API makes for the signed-in staff member to the browser, with the API's own
 * file name. Anyone else gets a 404, like every staff page. When the API refuses, the person lands
 * back on `backTo` with the status in `export`, and the page says what happened.
 */
export async function exportResponse(
  rawLocale: string,
  backTo: string,
  call: ExportCall,
): Promise<Response> {
  const lang: Locale = hasLocale(routing.locales, rawLocale) ? rawLocale : routing.defaultLocale;
  const claims = await currentClaims();
  if (claims === undefined || !isStaff(claims.roles)) {
    return new NextResponse(null, { status: 404 });
  }
  // No retries: a person is waiting on the click, and can click again.
  const api = await serverApi({ lang, retries: 0 });
  let outcome: Awaited<ReturnType<ExportCall>>;
  try {
    outcome = await call(api);
  } catch {
    return back(lang, backTo, 0);
  }
  const { data, response } = outcome;
  if (!response.ok || data === undefined || data === null) {
    return back(lang, backTo, response.status);
  }
  return new Response(data, {
    status: 200,
    headers: {
      'content-type': response.headers.get('content-type') ?? 'text/csv; charset=utf-8',
      'content-disposition': response.headers.get('content-disposition') ?? 'attachment',
      'cache-control': 'no-store',
    },
  });
}

function back(lang: Locale, backTo: string, status: number): Response {
  const separator = backTo.includes('?') ? '&' : '?';
  return new NextResponse(null, {
    status: 303,
    headers: { location: `/${lang}${backTo}${separator}export=${String(status)}` },
  });
}
