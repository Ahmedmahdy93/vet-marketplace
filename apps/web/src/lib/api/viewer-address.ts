/** IPv4 or IPv6 as a proxy writes it; anything else in the header is not an address. */
const ADDRESS = /^[0-9a-f.:]{1,45}$/iu;

/**
 * The visitor's address from X-Forwarded-For, `hops` proxies back: on AWS the load balancer (one
 * hop) or CloudFront and the load balancer (two) each append the address they saw, and whatever
 * the visitor wrote into the header themselves sits further left and is ignored. Undefined when
 * there are no proxies (development) or the header is shorter than the chain.
 */
export function viewerAddress(
  forwardedFor: string | null | undefined,
  hops: number,
): string | undefined {
  if (hops < 1 || forwardedFor === null || forwardedFor === undefined) return undefined;
  const chain = forwardedFor
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry !== '');
  const address = chain[chain.length - hops];
  return address !== undefined && ADDRESS.test(address) ? address : undefined;
}

/** TRUST_PROXY_HOPS: how many proxies stand in front of the web app; 0 (none) unless set. */
export function trustProxyHops(
  env: Readonly<Record<string, string | undefined>> = process.env,
): number {
  const value = env.TRUST_PROXY_HOPS?.trim();
  if (value === undefined || !/^\d{1,2}$/u.test(value)) return 0;
  return Number.parseInt(value, 10);
}
