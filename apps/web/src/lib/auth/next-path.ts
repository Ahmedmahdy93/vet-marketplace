/** Where to go after signing in: only a path of this site, never another host or a scheme. */
export function safeNextPath(value: unknown, fallback = '/account'): string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//'))
    return fallback;
  if (/[\\\s]|:/.test(value)) return fallback;
  return value;
}
