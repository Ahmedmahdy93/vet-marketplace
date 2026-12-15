import { exportResponse } from '@/lib/catalog/export-route';
import { myOffersPath, offerExportParams } from '@/lib/seller/forms';

interface RouteContext {
  params: Promise<{ locale: string; sellerId: string }>;
}

/** The store's offers file for its team; `?template=true` gives the header alone. */
export async function GET(request: Request, { params }: RouteContext): Promise<Response> {
  const { locale, sellerId } = await params;
  const query = offerExportParams(new URL(request.url).searchParams);
  return exportResponse(
    locale,
    myOffersPath(sellerId),
    (api) =>
      api.GET('/v1/sellers/{sellerId}/offers/export', {
        params: { path: { sellerId }, query },
        parseAs: 'stream',
      }),
    'account',
  );
}
