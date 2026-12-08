'use client';

import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { FormError } from '@/components/forms/form-messages';
import { SubmitButton } from '@/components/forms/submit-button';
import { TextField } from '@/components/forms/text-field';
import { type FormStatus, IDLE } from '@/lib/forms';

interface EraseAccountFormProps {
  action: (state: FormStatus, formData: FormData) => Promise<FormStatus>;
}

/** Erasure needs the password (accounts that have one) and an explicit tick: it cannot be undone. */
export function EraseAccountForm({ action }: EraseAccountFormProps) {
  const t = useTranslations('account.privacy.erasure');
  const tAuth = useTranslations('auth.fields');
  const [state, formAction] = useActionState(action, IDLE);
  const fields = state.status === 'error' ? state.fields : {};

  return (
    <form action={formAction} className="space-y-4">
      <FormError state={state} />
      <TextField
        name="password"
        type="password"
        label={tAuth('password')}
        error={fields.password}
        autoComplete="current-password"
        dir="ltr"
      />
      <label className="flex items-start gap-3 text-body-sm">
        <input type="checkbox" name="confirm" required className="mt-0.5 size-5 accent-primary" />
        <span>{t('confirm')}</span>
      </label>
      <SubmitButton variant="destructive">{t('submit')}</SubmitButton>
    </form>
  );
}
