import 'server-only';
import { getLocale } from 'next-intl/server';
import { cookies } from 'next/headers';
import { ACCESS_COOKIE } from '@/lib/auth/session';
import { VISITOR_ID_COOKIE, isVisitorId } from '@/lib/consent/visitor-id';
import { apiBaseUrl } from '@/lib/env';
import { type ApiClient, type ApiClientOptions, createApiClient } from './client';

type ServerApiOptions = Omit<ApiClientOptions, 'baseUrl' | 'lang'> & {
  lang?: ApiClientOptions['lang'];
};

/**
 * The API client for server code, in the request's language, carrying the signed-in user's
 * access token and the device's visitor id from their cookies. Server Components and Route
 * Handlers can leave `lang` out; a Server Action must pass it (bound from the component that
 * renders the form), because the URL's locale segment is not available inside actions.
 */
export async function serverApi(options: ServerApiOptions = {}): Promise<ApiClient> {
  const { lang = await getLocale(), ...rest } = options;
  const jar = await cookies();
  const accessToken = jar.get(ACCESS_COOKIE)?.value;
  const visitorId = jar.get(VISITOR_ID_COOKIE)?.value;
  return createApiClient({
    ...(accessToken !== undefined && accessToken !== '' && { accessToken }),
    ...(isVisitorId(visitorId) && { visitorId }),
    ...rest,
    baseUrl: apiBaseUrl(),
    lang,
  });
}
