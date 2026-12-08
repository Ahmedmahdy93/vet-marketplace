'use client';

import { useTranslations } from 'next-intl';
import Script from 'next/script';
import { useRef, useState, useTransition } from 'react';
import { FormError } from '@/components/forms/form-messages';
import { Button } from '@/components/ui/button';
import type { Locale } from '@/i18n/routing';
import type { SocialProvider } from '@/lib/auth/actions';
import type { SocialProviders } from '@/lib/auth/social';
import { type FormOutcome, IDLE } from '@/lib/forms';

interface SocialButtonsProps {
  locale: Locale;
  providers: SocialProviders;
  /** From the `vet_nonce` cookie; the API checks it against the token's nonce claim. */
  nonce: string | undefined;
  action: (provider: SocialProvider, idToken: string, name?: string) => Promise<FormOutcome>;
}

const GOOGLE_SCRIPT = 'https://accounts.google.com/gsi/client';
const APPLE_SCRIPT =
  'https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js';

/**
 * Google's own button (Google Identity Services draws it) and a Sign in with Apple button. Each
 * provider hands the browser an ID token, which goes to the API through the server action.
 */
export function SocialButtons({ locale, providers, nonce, action }: SocialButtonsProps) {
  const t = useTranslations('auth.social');
  const [state, setState] = useState<FormOutcome>(IDLE);
  const [pending, startTransition] = useTransition();
  const googleButton = useRef<HTMLDivElement>(null);
  const { google, apple } = providers;
  if (google === undefined && apple === undefined) return null;

  const submit = (provider: SocialProvider, idToken: string, name?: string) => {
    startTransition(async () => {
      setState(await action(provider, idToken, name));
    });
  };

  const renderGoogleButton = () => {
    const id = window.google?.accounts.id;
    const parent = googleButton.current;
    if (id === undefined || parent === null || google === undefined) return;
    id.initialize({
      client_id: google,
      callback: (response) => {
        submit('google', response.credential);
      },
      ux_mode: 'popup',
      ...(nonce !== undefined && { nonce }),
    });
    parent.replaceChildren();
    id.renderButton(parent, {
      type: 'standard',
      theme: 'outline',
      size: 'large',
      text: 'continue_with',
      shape: 'rectangular',
      logo_alignment: 'center',
      width: parent.clientWidth > 0 ? Math.min(parent.clientWidth, 400) : 320,
      locale,
    });
  };

  const signInWithApple = async () => {
    const auth = window.AppleID?.auth;
    if (auth === undefined || apple === undefined) return;
    auth.init({
      clientId: apple,
      scope: 'name email',
      redirectURI: `${window.location.origin}/${locale}/sign-in`,
      usePopup: true,
      ...(nonce !== undefined && { nonce }),
    });
    let response: AppleSignInResponse;
    try {
      response = await auth.signIn();
    } catch {
      return; // the person closed Apple's window
    }
    const name = [response.user?.name?.firstName, response.user?.name?.lastName]
      .filter((part): part is string => part !== undefined && part !== '')
      .join(' ');
    submit('apple', response.authorization.id_token, name === '' ? undefined : name);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 text-caption text-muted-foreground">
        <span aria-hidden="true" className="h-px flex-1 bg-border" />
        {t('or')}
        <span aria-hidden="true" className="h-px flex-1 bg-border" />
      </div>
      <FormError state={state} />
      {google !== undefined && (
        <>
          <Script src={GOOGLE_SCRIPT} strategy="afterInteractive" onReady={renderGoogleButton} />
          <div ref={googleButton} className="flex min-h-11 justify-center" />
        </>
      )}
      {apple !== undefined && (
        <>
          <Script src={APPLE_SCRIPT} strategy="afterInteractive" />
          <Button
            type="button"
            variant="outline"
            className="w-full border-black bg-black text-white hover:bg-neutral-800 hover:text-white"
            disabled={pending}
            onClick={() => {
              void signInWithApple();
            }}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
              <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
            </svg>
            {t('apple')}
          </Button>
        </>
      )}
    </div>
  );
}
