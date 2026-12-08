export const dynamic = 'force-dynamic';

/** The load balancer's target check for the web service; says nothing about the API. */
export function GET(): Response {
  return Response.json({ status: 'ok' }, { headers: { 'Cache-Control': 'no-store' } });
}
