/**
 * The web app's own public origin, such as https://staging.example.com, from WEB_URL. On AWS the
 * app stack sets it; in development it is unset and the app runs on http://localhost:3001.
 */
export function webUrl(): string | undefined {
  const value = process.env.WEB_URL?.trim().replace(/\/+$/u, '');
  return value !== undefined && value !== '' ? value : undefined;
}

/**
 * Whether cookies carry the Secure flag. The public origin decides when it is known: https yes,
 * plain http no (a staging environment that has no host name yet would otherwise lose every
 * cookie). Without it, cookies are Secure outside development.
 */
export function secureCookies(): boolean {
  const origin = webUrl();
  if (origin !== undefined) return origin.startsWith('https://');
  return process.env.NODE_ENV === 'production';
}
