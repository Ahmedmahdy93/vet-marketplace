import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';
import { fileURLToPath } from 'node:url';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

/**
 * Sent with every response. The Content-Security-Policy differs per page (a nonce each time), so
 * src/proxy.ts sets it. Opening a window keeps the opener (Google's and Apple's sign-in popups
 * answer through it), but a page of another site that opens this one cannot reach into it.
 */
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
];

const config: NextConfig = {
  // A self-contained server for the Docker image (apps/web/Dockerfile).
  output: 'standalone',
  // The repository root, so the standalone output carries the workspace packages the app imports.
  outputFileTracingRoot: fileURLToPath(new URL('../../', import.meta.url)),
  reactStrictMode: true,
  poweredByHeader: false,
  headers: () => Promise.resolve([{ source: '/(.*)', headers: securityHeaders }]),
};

export default withNextIntl(config);
