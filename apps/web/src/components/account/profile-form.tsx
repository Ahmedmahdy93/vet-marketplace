'use client';

import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { FormError, FormSuccess } from '@/components/forms/form-messages';
import { SubmitButton } from '@/components/forms/submit-button';
import { TextField } from '@/components/forms/text-field';
import { NativeSelect } from '@/components/ui/native-select';
import { LANGUAGE_NAMES, routing } from '@/i18n/routing';
import type { ProfileValues } from '@/lib/account/actions';
import { type FormStatus, IDLE } from '@/lib/forms';

interface ProfileFormProps {
  action: (
    state: FormStatus<ProfileValues>,
    formData: FormData,
  ) => Promise<FormStatus<ProfileValues>>;
  profile: ProfileValues;
}

export function ProfileForm({ action, profile }: ProfileFormProps) {
  const t = useTranslations('account.profile');
  const tAuth = useTranslations('auth.fields');
  const [state, formAction] = useActionState(action, IDLE);
  const values = state.status === 'idle' ? profile : { ...profile, ...state.values };
  const fields = state.status === 'error' ? state.fields : {};

  return (
    <form action={formAction} className="space-y-4">
      <FormError state={state} />
      {state.status === 'success' && <FormSuccess>{t('saved')}</FormSuccess>}
      <TextField
        name="name"
        label={tAuth('name')}
        description={tAuth('nameHint')}
        error={fields.name}
        defaultValue={values.name}
        autoComplete="name"
        maxLength={120}
      />
      <div className="flex flex-col gap-1.5">
        <label htmlFor="preferredLanguage" className="text-label">
          {t('language')}
        </label>
        <NativeSelect
          id="preferredLanguage"
          name="preferredLanguage"
          defaultValue={values.preferredLanguage}
          aria-invalid={fields.preferredLanguage !== undefined || undefined}
        >
          {routing.locales.map((locale) => (
            <option key={locale} value={locale}>
              {LANGUAGE_NAMES[locale]}
            </option>
          ))}
        </NativeSelect>
        {fields.preferredLanguage !== undefined && (
          <p className="text-caption text-destructive">{fields.preferredLanguage}</p>
        )}
      </div>
      <SubmitButton>{t('submit')}</SubmitButton>
    </form>
  );
}
