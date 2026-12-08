'use client';

import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { FormError } from '@/components/forms/form-messages';
import { SubmitButton } from '@/components/forms/submit-button';
import { TextField } from '@/components/forms/text-field';
import type { SignUpValues } from '@/lib/auth/actions';
import { type FormStatus, IDLE } from '@/lib/forms';

interface SignUpFormProps {
  action: (
    state: FormStatus<SignUpValues>,
    formData: FormData,
  ) => Promise<FormStatus<SignUpValues>>;
}

export function SignUpForm({ action }: SignUpFormProps) {
  const t = useTranslations('auth');
  const [state, formAction] = useActionState(action, IDLE);
  const values = state.status === 'error' ? state.values : {};
  const fields = state.status === 'error' ? state.fields : {};
  const message =
    state.status === 'error' && state.messageKey === 'signUp.existingAccount'
      ? t('signUp.existingAccount')
      : undefined;

  return (
    <form action={formAction} className="space-y-4">
      <FormError state={state} message={message} />
      <TextField
        name="name"
        label={t('fields.name')}
        description={t('fields.nameHint')}
        error={fields.name}
        defaultValue={values.name}
        autoComplete="name"
        maxLength={120}
      />
      <TextField
        name="identifier"
        label={t('fields.identifier')}
        description={t('fields.identifierHint')}
        error={fields.identifier}
        defaultValue={values.identifier}
        autoComplete="username"
        inputMode="email"
        dir="ltr"
        required
      />
      <TextField
        name="password"
        type="password"
        label={t('fields.password')}
        description={t('fields.passwordHint')}
        error={fields.password}
        autoComplete="new-password"
        dir="ltr"
        minLength={8}
        maxLength={128}
        required
      />
      <p className="text-caption text-muted-foreground">{t('signUp.terms')}</p>
      <SubmitButton className="w-full">{t('signUp.submit')}</SubmitButton>
    </form>
  );
}
