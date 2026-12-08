import { hasLocale } from 'next-intl';
import { NextResponse } from 'next/server';
import { routing } from '@/i18n/routing';
import { adminPath, isStaff } from '@/lib/admin/forms';
import { isApiError, unwrap } from '@/lib/api/problem';
import { serverApi } from '@/lib/api/server';
import { currentClaims } from '@/lib/auth/server';

interface RouteContext {
  params: Promise<{ locale: string; organizationId: string; documentId: string }>;
}

/**
 * Sends staff to the document's short-lived download link; the file itself never passes through
 * the web app. When no link can be made, staff land back on the review page, which says why.
 */
export async function GET(_request: Request, { params }: RouteContext): Promise<Response> {
  const { locale, organizationId, documentId } = await params;
  const lang = hasLocale(routing.locales, locale) ? locale : routing.defaultLocale;
  const claims = await currentClaims();
  if (claims === undefined || !isStaff(claims.roles)) {
    return new NextResponse(null, { status: 404 });
  }
  try {
    // No retries: a person is waiting on the click, and can click again.
    const api = await serverApi({ lang, retries: 0 });
    const { url } = await unwrap(
      api.GET('/v1/admin/organizations/{organizationId}/documents/{documentId}/download-url', {
        params: { path: { organizationId, documentId } },
      }),
    );
    return NextResponse.redirect(url, 302);
  } catch (error) {
    if (!isApiError(error)) throw error;
    const review = `/${lang}${adminPath(`/verifications/${organizationId}`)}`;
    return new NextResponse(null, {
      status: 303,
      headers: { location: `${review}?document=${String(error.problem.status)}` },
    });
  }
}
