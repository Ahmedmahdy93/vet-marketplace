import { productExportParams } from '@/lib/catalog/csv';
import { exportResponse } from '@/lib/catalog/export-route';
import { productsPath } from '@/lib/catalog/forms';

interface RouteContext {
  params: Promise<{ locale: string }>;
}

/** The products file, with the list's filters applied; `?template=true` gives the header alone. */
export async function GET(request: Request, { params }: RouteContext): Promise<Response> {
  const { locale } = await params;
  const query = productExportParams(new URL(request.url).searchParams);
  return exportResponse(locale, productsPath(), (api) =>
    api.GET('/v1/admin/catalog/exports/products', { params: { query }, parseAs: 'stream' }),
  );
}
