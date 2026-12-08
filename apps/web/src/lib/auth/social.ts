import 'server-only';
import { serverApi } from '@/lib/api/server';

export interface SocialProviders {
  readonly google?: string;
  readonly apple?: string;
}

const clientId = (value: string | undefined) =>
  value !== undefined && value.trim() !== '' ? value.trim() : undefined;

/**
 * Which social buttons to show: the `social_login` switch must be on, and the provider's web
 * client id configured (GOOGLE_CLIENT_ID, APPLE_CLIENT_ID, read when the page renders so that one
 * image serves every environment). An API that does not answer hides the buttons rather than
 * breaking the page.
 */
export async function socialProviders(): Promise<SocialProviders> {
  try {
    const api = await serverApi();
    const { data } = await api.GET('/v1/features');
    if (data?.social_login !== true) return {};
  } catch {
    return {};
  }
  const google = clientId(process.env.GOOGLE_CLIENT_ID);
  const apple = clientId(process.env.APPLE_CLIENT_ID);
  return { ...(google !== undefined && { google }), ...(apple !== undefined && { apple }) };
}
