import 'server-only';
import { getLocale } from 'next-intl/server';
import { apiBaseUrl } from '@/lib/env';
import { type ApiClient, type ApiClientOptions, createApiClient } from './client';

/**
 * The API client for server code, in the request's language. Server Components and Route
 * Handlers can leave `lang` out; a Server Action must pass it (bound from the component that
 * renders the form), because the URL's locale segment is not available inside actions.
 */
export async function serverApi(
  options: Omit<ApiClientOptions, 'baseUrl' | 'lang'> & { lang?: ApiClientOptions['lang'] } = {},
): Promise<ApiClient> {
  const { lang = await getLocale(), ...rest } = options;
  return createApiClient({ ...rest, baseUrl: apiBaseUrl(), lang });
}
