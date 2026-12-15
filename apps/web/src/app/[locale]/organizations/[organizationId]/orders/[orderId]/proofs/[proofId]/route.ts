import { orderPath } from '@/lib/orders/forms';
import { proofFileResponse } from '@/lib/orders/proof-route';

interface RouteContext {
  params: Promise<{ locale: string; organizationId: string; orderId: string; proofId: string }>;
}

/** The receipt of a transfer proof the organization sent, for its members. */
export async function GET(_request: Request, { params }: RouteContext): Promise<Response> {
  const { locale, organizationId, orderId, proofId } = await params;
  return proofFileResponse(
    locale,
    orderPath(organizationId, orderId),
    (api) =>
      api.GET(
        '/v1/organizations/{organizationId}/orders/{orderId}/payment/proofs/{proofId}/file-url',
        { params: { path: { organizationId, orderId, proofId } } },
      ),
    'account',
  );
}
