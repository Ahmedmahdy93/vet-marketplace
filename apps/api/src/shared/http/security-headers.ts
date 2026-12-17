import type { NextFunction, Request, Response } from 'express';

/**
 * What a browser must not do with anything this API sends: it answers JSON and CSV files only,
 * never a page, so nothing may run, load, be framed, be sniffed into another type, be read by
 * another site's page or say where it was linked from. HSTS comes from the edge (CloudFront) for
 * every host name.
 */
export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'Content-Security-Policy':
    "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
};

export function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
  next();
}
