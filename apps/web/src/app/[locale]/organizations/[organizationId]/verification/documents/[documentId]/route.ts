import { proofFileResponse } from '@/lib/orders/proof-route';
import { organizationPath } from '@/lib/organizations/forms';

interface RouteContext {
  params: Promise<{ locale: string; organizationId: string; documentId: string }>;
}

/** A paper the organization attached for verification, for its members. */
export async function GET(_request: Request, { params }: RouteContext): Promise<Response> {
  const { locale, organizationId, documentId } = await params;
  return proofFileResponse(
    locale,
    organizationPath(organizationId, '/verification'),
    (api) =>
      api.GET('/v1/organizations/{organizationId}/documents/{documentId}/download-url', {
        params: { path: { organizationId, documentId } },
      }),
    'account',
  );
}
