'use client';

import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { FormError } from '@/components/forms/form-messages';
import { SubmitButton } from '@/components/forms/submit-button';
import { TextField } from '@/components/forms/text-field';
import { type FormStatus, IDLE } from '@/lib/forms';
import type { JoinValues } from '@/lib/organizations/actions';

interface JoinFormProps {
  action: (state: FormStatus<JoinValues>, formData: FormData) => Promise<FormStatus<JoinValues>>;
  initialCode?: string | undefined;
}

export function JoinForm({ action, initialCode }: JoinFormProps) {
  const t = useTranslations('organizations.joinPage');
  const [state, formAction] = useActionState(action, IDLE);
  const values = state.status === 'error' ? state.values : { code: initialCode };
  const fields = state.status === 'error' ? state.fields : {};

  return (
    <form action={formAction} className="space-y-4">
      <FormError state={state} />
      <TextField
        name="code"
        label={t('code')}
        error={fields.code}
        defaultValue={values.code}
        autoComplete="off"
        dir="ltr"
        pattern="[A-Za-z0-9_\-]{22}"
        maxLength={22}
        required
      />
      <SubmitButton className="w-full">{t('submit')}</SubmitButton>
    </form>
  );
}
