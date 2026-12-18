import { CONSENT_POLICY_VERSION } from '@vet/analytics-events';

export const CONSENT_COOKIE = 'vet_consent';

/**
 * Bumped in `@vet/analytics-events` when the privacy notice changes materially: the banner then
 * asks again, and the API counts only a choice made under it.
 */
export { CONSENT_POLICY_VERSION };

export interface ConsentChoice {
  readonly analytics: boolean;
  readonly policyVersion: string;
}

/** Cookie value `1.2026-12-18` (analytics allowed under that policy) or `0.2026-12-18`. */
export function serializeConsent(choice: ConsentChoice): string {
  return `${choice.analytics ? '1' : '0'}.${choice.policyVersion}`;
}

export function parseConsent(value: string | undefined): ConsentChoice | undefined {
  const match = value === undefined ? null : /^([01])\.([A-Za-z0-9._-]{1,32})$/.exec(value);
  const [, flag, policyVersion] = match ?? [];
  if (flag === undefined || policyVersion === undefined) return undefined;
  return { analytics: flag === '1', policyVersion };
}

/** The banner stays away only while the stored choice answers the current policy. */
export const isCurrentConsent = (choice: ConsentChoice | undefined): choice is ConsentChoice =>
  choice?.policyVersion === CONSENT_POLICY_VERSION;

export function consentCookieOptions(secure: boolean) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure,
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
  };
}
