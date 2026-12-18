import { boundedText } from '@/lib/analytics/beacon-body';
import { apiBaseUrl } from '@/lib/api/base-url';
import { trustProxyHops, viewerAddress } from '@/lib/api/viewer-address';

/** A product id in JSON is some 60 bytes; anything far larger is not a beacon. */
const MAX_BODY_BYTES = 1024;

/**
 * The product-view beacon on the site's own host (architecture doc, "Analytics"). With a domain
 * every path of the web host reaches this app, so the browser's `POST /v1/product-views` lands
 * here and goes on to the API's route of the same name with only the body, the browser's name
 * (for the bot filter) and the visitor's address (for the rate limit): no cookie, token or
 * visitor id. Without a domain the load balancer sends `/v1/*` to the API itself.
 */
export async function POST(request: Request): Promise<Response> {
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (declared > MAX_BODY_BYTES) return new Response(null, { status: 413 });
  const body = await boundedText(request, MAX_BODY_BYTES);
  if (body === undefined) return new Response(null, { status: 413 });

  const headers = new Headers({ 'Content-Type': 'application/json' });
  const userAgent = request.headers.get('user-agent');
  if (userAgent !== null) headers.set('User-Agent', userAgent);
  const forwardedFor = viewerAddress(request.headers.get('x-forwarded-for'), trustProxyHops());
  if (forwardedFor !== undefined) headers.set('X-Forwarded-For', forwardedFor);
  try {
    const response = await fetch(`${apiBaseUrl()}/v1/product-views`, {
      method: 'POST',
      headers,
      body,
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });
    await response.body?.cancel();
    return new Response(null, { status: response.status });
  } catch (cause) {
    console.warn('Product view not forwarded', {
      cause: cause instanceof Error ? cause.name : 'unknown',
    });
    return new Response(null, { status: 503 });
  }
}
