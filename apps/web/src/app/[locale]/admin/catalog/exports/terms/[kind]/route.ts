import { NextResponse } from 'next/server';
import { termExportParams } from '@/lib/catalog/csv';
import { exportResponse } from '@/lib/catalog/export-route';
import { isTermKind, termsPath } from '@/lib/catalog/forms';

interface RouteContext {
  params: Promise<{ locale: string; kind: string }>;
}

/** One kind of term as a file; `?template=true` gives the header alone. */
export async function GET(request: Request, { params }: RouteContext): Promise<Response> {
  const { locale, kind } = await params;
  if (!isTermKind(kind)) return new NextResponse(null, { status: 404 });
  const query = termExportParams(new URL(request.url).searchParams);
  return exportResponse(locale, termsPath(kind), (api) =>
    api.GET('/v1/admin/catalog/exports/terms/{kind}', {
      params: { path: { kind }, query },
      parseAs: 'stream',
    }),
  );
}
