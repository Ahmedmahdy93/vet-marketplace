'use client';

import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { FormError } from '@/components/forms/form-messages';
import { SubmitButton } from '@/components/forms/submit-button';
import { TextField } from '@/components/forms/text-field';
import { Link } from '@/i18n/navigation';
import type { SignInValues } from '@/lib/auth/actions';
import { type FormStatus, IDLE } from '@/lib/forms';

interface SignInFormProps {
  action: (
    state: FormStatus<SignInValues>,
    formData: FormData,
  ) => Promise<FormStatus<SignInValues>>;
  /** Where to go afterwards; already checked to be a path of this site. */
  next: string;
}

export function SignInForm({ action, next }: SignInFormProps) {
  const t = useTranslations('auth');
  const [state, formAction] = useActionState(action, IDLE);
  const values = state.status === 'error' ? state.values : {};
  const fields = state.status === 'error' ? state.fields : {};

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <FormError state={state} />
      <TextField
        name="identifier"
        label={t('fields.identifier')}
        description={t('fields.identifierHint')}
        error={fields.identifier}
        defaultValue={values.identifier}
        autoComplete="username"
        inputMode="email"
        dir="ltr"
        className="[&_input]:text-start"
        required
      />
      <TextField
        name="password"
        type="password"
        label={t('fields.password')}
        error={fields.password}
        autoComplete="current-password"
        dir="ltr"
        required
      />
      <p className="text-end text-body-sm">
        <Link href="/password-reset" className="text-primary underline-offset-4 hover:underline">
          {t('signIn.forgot')}
        </Link>
      </p>
      <SubmitButton className="w-full">{t('signIn.submit')}</SubmitButton>
    </form>
  );
}
