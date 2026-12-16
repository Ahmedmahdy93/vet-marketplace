/**
 * How many proxies stand between the internet and this process (`TRUST_PROXY_HOPS`): 0 when it
 * listens on its own (development, tests), 2 on AWS, where the load balancer and, before it,
 * either CloudFront or the web app (which forwards each visitor's address) add to
 * X-Forwarded-For. Express then reads the client's address that many hops back, so the rate
 * limits and the request logs see the visitor rather than the load balancer. Anything a visitor
 * wrote into the header themselves sits further back and is ignored.
 */
export function trustProxyHops(env: NodeJS.ProcessEnv = process.env): number {
  const value = env.TRUST_PROXY_HOPS?.trim();
  if (value === undefined || value === '') return 0;
  if (!/^\d{1,2}$/u.test(value)) {
    throw new Error(`TRUST_PROXY_HOPS must be a whole number of proxies, not "${value}"`);
  }
  return Number.parseInt(value, 10);
}
