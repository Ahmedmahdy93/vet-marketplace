'use client';

import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { FormError, FormSuccess } from '@/components/forms/form-messages';
import { SubmitButton } from '@/components/forms/submit-button';
import { TextField } from '@/components/forms/text-field';
import { type FormStatus, IDLE } from '@/lib/forms';

interface ChangePasswordFormProps {
  action: (state: FormStatus, formData: FormData) => Promise<FormStatus>;
}

export function ChangePasswordForm({ action }: ChangePasswordFormProps) {
  const t = useTranslations('account.security.password');
  const tAuth = useTranslations('auth.fields');
  const [state, formAction] = useActionState(action, IDLE);
  const fields = state.status === 'error' ? state.fields : {};

  return (
    <form action={formAction} className="space-y-4">
      <FormError state={state} />
      {state.status === 'success' && <FormSuccess>{t('saved')}</FormSuccess>}
      <TextField
        name="currentPassword"
        type="password"
        label={tAuth('currentPassword')}
        error={fields.currentPassword}
        autoComplete="current-password"
        dir="ltr"
        required
      />
      <TextField
        name="newPassword"
        type="password"
        label={tAuth('newPassword')}
        description={tAuth('passwordHint')}
        error={fields.newPassword}
        autoComplete="new-password"
        dir="ltr"
        minLength={8}
        maxLength={128}
        required
      />
      <SubmitButton>{t('submit')}</SubmitButton>
    </form>
  );
}
