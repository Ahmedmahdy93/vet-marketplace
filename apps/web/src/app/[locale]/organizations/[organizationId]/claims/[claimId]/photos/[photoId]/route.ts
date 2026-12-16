import { claimPath } from '@/lib/claims/forms';
import { proofFileResponse } from '@/lib/orders/proof-route';

interface RouteContext {
  params: Promise<{ locale: string; organizationId: string; claimId: string; photoId: string }>;
}

/** A photo the organization sent with its claim, for its members. */
export async function GET(_request: Request, { params }: RouteContext): Promise<Response> {
  const { locale, organizationId, claimId, photoId } = await params;
  return proofFileResponse(
    locale,
    claimPath(organizationId, claimId),
    (api) =>
      api.GET('/v1/organizations/{organizationId}/claims/{claimId}/photos/{photoId}/file-url', {
        params: { path: { organizationId, claimId, photoId } },
      }),
    'account',
  );
}
