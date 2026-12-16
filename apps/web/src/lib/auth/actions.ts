'use server';

import { hasLocale } from 'next-intl';
import { redirect } from '@/i18n/navigation';
import { type Locale, routing } from '@/i18n/routing';
import { firstTouchHeader } from '@/lib/analytics/server';
import { unwrap } from '@/lib/api/problem';
import { serverApi } from '@/lib/api/server';
import { failed, type FormStatus, text, textValues } from '@/lib/forms';
import { safeNextPath } from './next-path';
import { currentNonce, forgetSession, storeSession } from './server';
import type { SessionTokens } from './session';

const asLocale = (locale: string): Locale =>
  hasLocale(routing.locales, locale) ? locale : routing.defaultLocale;

type Session = SessionTokens & { readonly user: { readonly preferredLanguage: Locale } };

/** After any sign-in: keep the session and continue in the account's own language. */
async function enter(session: Session, nextPath: string): Promise<never> {
  await storeSession(session);
  return redirect({ href: nextPath, locale: session.user.preferredLanguage });
}

export interface SignInValues {
  identifier: string;
}

export async function signIn(
  locale: string,
  _previous: FormStatus<SignInValues>,
  formData: FormData,
): Promise<FormStatus<SignInValues>> {
  const lang = asLocale(locale);
  const values = textValues(formData, ['identifier']);
  let session: Session;
  try {
    const api = await serverApi({ lang });
    session = await unwrap(
      api.POST('/v1/auth/sign-in', {
        body: { identifier: values.identifier ?? '', password: text(formData, 'password') },
      }),
    );
  } catch (error) {
    return failed(error, values);
  }
  return enter(session, safeNextPath(formData.get('next')));
}

export interface SignUpValues {
  identifier: string;
  name: string;
}

/**
 * The API answers 202 whether or not the email or phone was free (it tells the owner instead),
 * so the account is opened by signing in right after. When that fails, the person most likely
 * has an account already: the form says so without confirming it.
 */
export async function signUp(
  locale: string,
  _previous: FormStatus<SignUpValues>,
  formData: FormData,
): Promise<FormStatus<SignUpValues>> {
  const lang = asLocale(locale);
  const values = textValues(formData, ['identifier', 'name']);
  const identifier = values.identifier ?? '';
  const password = text(formData, 'password');
  let session: Session;
  try {
    const api = await serverApi({ lang });
    const header = await firstTouchHeader();
    await unwrap(
      api.POST('/v1/auth/sign-up', {
        ...(header !== undefined && { params: { header } }),
        body: {
          identifier,
          password,
          preferredLanguage: lang,
          ...(values.name !== undefined && values.name !== '' && { name: values.name }),
        },
      }),
    );
    try {
      session = await unwrap(api.POST('/v1/auth/sign-in', { body: { identifier, password } }));
    } catch (error) {
      return failed(error, values, 'signUp.existingAccount');
    }
  } catch (error) {
    return failed(error, values);
  }
  return enter(session, '/account');
}

export type SocialProvider = 'google' | 'apple';

/** Called by the Google and Apple buttons with the ID token the provider gave the browser. */
export async function signInWithProvider(
  locale: string,
  provider: SocialProvider,
  idToken: string,
  name?: string,
): Promise<FormStatus> {
  const lang = asLocale(locale);
  let session: Session;
  try {
    const api = await serverApi({ lang });
    const [nonce, header] = await Promise.all([currentNonce(), firstTouchHeader()]);
    const body = {
      idToken,
      ...(nonce !== undefined && { nonce }),
      ...(name !== undefined && name !== '' && { name }),
    };
    // A first sign-in with Google or Apple opens the account, so it carries the first touch too.
    const request = { ...(header !== undefined && { params: { header } }), body };
    session = await unwrap(
      provider === 'google'
        ? api.POST('/v1/auth/sign-in/google', request)
        : api.POST('/v1/auth/sign-in/apple', request),
    );
  } catch (error) {
    return failed(error, {});
  }
  return enter(session, '/account');
}

export async function signOut(locale: string): Promise<void> {
  const lang = asLocale(locale);
  try {
    const api = await serverApi({ lang });
    await api.POST('/v1/auth/sign-out');
  } catch {
    // The cookies go either way; the API's session expires on its own if this did not reach it.
  }
  await forgetSession();
  redirect({ href: '/', locale: lang });
}

export async function signOutEverywhere(locale: string): Promise<void> {
  const lang = asLocale(locale);
  try {
    const api = await serverApi({ lang });
    await api.POST('/v1/auth/sign-out-all');
  } catch {
    // As above.
  }
  await forgetSession();
  redirect({ href: '/sign-in', locale: lang });
}

export interface ResetValues {
  identifier: string;
}

/** Always answers success: whether the email or phone has an account is not revealed. */
export async function requestPasswordReset(
  locale: string,
  _previous: FormStatus<ResetValues>,
  formData: FormData,
): Promise<FormStatus<ResetValues>> {
  const lang = asLocale(locale);
  const values = textValues(formData, ['identifier']);
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.POST('/v1/auth/password-reset/request', {
        body: { identifier: values.identifier ?? '' },
      }),
    );
  } catch (error) {
    return failed(error, values);
  }
  return { status: 'success', values };
}

export async function confirmPasswordReset(
  locale: string,
  _previous: FormStatus<ResetValues>,
  formData: FormData,
): Promise<FormStatus<ResetValues>> {
  const lang = asLocale(locale);
  const values = textValues(formData, ['identifier']);
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.POST('/v1/auth/password-reset/confirm', {
        body: {
          identifier: values.identifier ?? '',
          code: text(formData, 'code').trim(),
          newPassword: text(formData, 'newPassword'),
        },
      }),
    );
  } catch (error) {
    return failed(error, values);
  }
  return redirect({ href: '/sign-in?reset=done', locale: lang });
}
