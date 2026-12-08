export const VISITOR_ID_COOKIE = 'vet_vid';

/** What the API accepts as `X-Visitor-Id` / `visitorId`. */
export const VISITOR_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

export const isVisitorId = (value: unknown): value is string =>
  typeof value === 'string' && VISITOR_ID_PATTERN.test(value);

/** 128 random bits as 22 URL-safe characters: pseudonymous, never derived from the person. */
export function newVisitorId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

export function visitorIdCookieOptions(secure: boolean) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure,
    path: '/',
    maxAge: 60 * 60 * 24 * 400,
  };
}
