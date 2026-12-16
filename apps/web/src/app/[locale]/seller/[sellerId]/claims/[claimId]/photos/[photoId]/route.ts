import { myClaimPath } from '@/lib/claims/forms';
import { proofFileResponse } from '@/lib/orders/proof-route';

interface RouteContext {
  params: Promise<{ locale: string; sellerId: string; claimId: string; photoId: string }>;
}

/** A photo of a claim on the store's order, for its team. */
export async function GET(_request: Request, { params }: RouteContext): Promise<Response> {
  const { locale, sellerId, claimId, photoId } = await params;
  return proofFileResponse(
    locale,
    myClaimPath(sellerId, claimId),
    (api) =>
      api.GET('/v1/sellers/{sellerId}/claims/{claimId}/photos/{photoId}/file-url', {
        params: { path: { sellerId, claimId, photoId } },
      }),
    'account',
  );
}
