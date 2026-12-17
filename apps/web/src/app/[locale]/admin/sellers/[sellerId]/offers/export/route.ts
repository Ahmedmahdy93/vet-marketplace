import { exportResponse } from '@/lib/catalog/export-route';
import { offerExportParams } from '@/lib/seller/forms';
import { sellerPath } from '@/lib/sellers/forms';

interface RouteContext {
  params: Promise<{ locale: string; sellerId: string }>;
}

/**
 * A seller's offers file for administrators, the platform's own store included; `?template=true`
 * gives the header alone. Staff only here; the API answers operations staff 403, which sends them
 * back to the offers page with the status.
 */
export async function GET(request: Request, { params }: RouteContext): Promise<Response> {
  const { locale, sellerId } = await params;
  const query = offerExportParams(new URL(request.url).searchParams);
  return exportResponse(locale, sellerPath(sellerId, '/offers'), (api) =>
    api.GET('/v1/admin/sellers/{sellerId}/offers/export', {
      params: { path: { sellerId }, query },
      parseAs: 'stream',
    }),
  );
}
