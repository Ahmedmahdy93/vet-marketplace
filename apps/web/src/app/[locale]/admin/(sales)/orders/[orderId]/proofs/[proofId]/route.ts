import { deskOrderPath } from '@/lib/orders/forms';
import { proofFileResponse } from '@/lib/orders/proof-route';

interface RouteContext {
  params: Promise<{ locale: string; orderId: string; proofId: string }>;
}

/** The receipt of a transfer proof, for staff. */
export async function GET(_request: Request, { params }: RouteContext): Promise<Response> {
  const { locale, orderId, proofId } = await params;
  return proofFileResponse(
    locale,
    deskOrderPath(orderId),
    (api) =>
      api.GET('/v1/admin/orders/{orderId}/payment/proofs/{proofId}/file-url', {
        params: { path: { orderId, proofId } },
      }),
    'staff',
  );
}
