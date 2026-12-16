import { deskClaimPath } from '@/lib/claims/forms';
import { proofFileResponse } from '@/lib/orders/proof-route';

interface RouteContext {
  params: Promise<{ locale: string; claimId: string; photoId: string }>;
}

/** A photo of a claim, for staff. */
export async function GET(_request: Request, { params }: RouteContext): Promise<Response> {
  const { locale, claimId, photoId } = await params;
  return proofFileResponse(
    locale,
    deskClaimPath(claimId),
    (api) =>
      api.GET('/v1/admin/claims/{claimId}/photos/{photoId}/file-url', {
        params: { path: { claimId, photoId } },
      }),
    'staff',
  );
}
