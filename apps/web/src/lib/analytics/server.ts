import 'server-only';
import { parseFirstTouch, serializeFirstTouch } from '@vet/analytics-events';
import { cookies } from 'next/headers';
import { CONSENT_COOKIE, isCurrentConsent, parseConsent } from '@/lib/consent/policy';
import { FIRST_TOUCH_COOKIE } from './first-touch-cookie';

/** Whether the visitor accepted analytics under the current policy, from the httpOnly cookie. */
export async function analyticsConsent(): Promise<boolean> {
  const choice = parseConsent((await cookies()).get(CONSENT_COOKIE)?.value);
  return isCurrentConsent(choice) && choice.analytics;
}

/**
 * The `X-First-Touch` header for the calls that may open an account (sign-up, Google, Apple):
 * the visitor's first touch, re-checked, only while they accept analytics. The API keeps it with
 * the new account for revenue by channel and ignores it for an existing one.
 */
export async function firstTouchHeader(): Promise<{ 'X-First-Touch': string } | undefined> {
  if (!(await analyticsConsent())) return undefined;
  const touch = parseFirstTouch((await cookies()).get(FIRST_TOUCH_COOKIE)?.value);
  return touch === null ? undefined : { 'X-First-Touch': serializeFirstTouch(touch) };
}
