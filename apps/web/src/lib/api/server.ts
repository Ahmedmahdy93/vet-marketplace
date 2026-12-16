import 'server-only';
import { getLocale } from 'next-intl/server';
import { cookies, headers } from 'next/headers';
import { ACCESS_COOKIE } from '@/lib/auth/session';
import { VISITOR_ID_COOKIE, isVisitorId } from '@/lib/consent/visitor-id';
import { apiBaseUrl } from '@/lib/env';
import { type ApiClient, type ApiClientOptions, createApiClient } from './client';
import { trustProxyHops, viewerAddress } from './viewer-address';

type ServerApiOptions = Omit<ApiClientOptions, 'baseUrl' | 'lang'> & {
  lang?: ApiClientOptions['lang'];
};

/**
 * The API client for server code, in the request's language, carrying the signed-in user's
 * access token and the device's visitor id from their cookies, and the visitor's address so the
 * API's rate limits count them rather than this server. Server Components and Route Handlers can
 * leave `lang` out; a Server Action must pass it (bound from the component that renders the
 * form), because the URL's locale segment is not available inside actions.
 */
export async function serverApi(options: ServerApiOptions = {}): Promise<ApiClient> {
  const { lang = await getLocale(), ...rest } = options;
  const [jar, requestHeaders] = await Promise.all([cookies(), headers()]);
  const accessToken = jar.get(ACCESS_COOKIE)?.value;
  const visitorId = jar.get(VISITOR_ID_COOKIE)?.value;
  const forwardedFor = viewerAddress(requestHeaders.get('x-forwarded-for'), trustProxyHops());
  return createApiClient({
    ...(accessToken !== undefined && accessToken !== '' && { accessToken }),
    ...(isVisitorId(visitorId) && { visitorId }),
    ...(forwardedFor !== undefined && { forwardedFor }),
    ...rest,
    baseUrl: apiBaseUrl(),
    lang,
  });
}
