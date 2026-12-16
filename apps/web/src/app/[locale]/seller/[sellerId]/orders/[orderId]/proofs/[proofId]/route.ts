import { proofFileResponse } from '@/lib/orders/proof-route';
import { myOrderPath } from '@/lib/seller/forms';

interface RouteContext {
  params: Promise<{ locale: string; sellerId: string; orderId: string; proofId: string }>;
}

/** The receipt of a transfer proof, for the store's team. */
export async function GET(_request: Request, { params }: RouteContext): Promise<Response> {
  const { locale, sellerId, orderId, proofId } = await params;
  return proofFileResponse(
    locale,
    myOrderPath(sellerId, orderId),
    (api) =>
      api.GET('/v1/sellers/{sellerId}/orders/{orderId}/payment/proofs/{proofId}/file-url', {
        params: { path: { sellerId, orderId, proofId } },
      }),
    'account',
  );
}
