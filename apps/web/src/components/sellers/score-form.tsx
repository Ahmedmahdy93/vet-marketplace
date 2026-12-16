'use client';

import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { FormError, FormSuccess } from '@/components/forms/form-messages';
import { SubmitButton } from '@/components/forms/submit-button';
import { TextField } from '@/components/forms/text-field';
import { type FormStatus, IDLE } from '@/lib/forms';
import type { ScoreValues } from '@/lib/sellers/actions';

interface ScoreFormProps {
  score: number;
  version: number;
  action: (state: FormStatus<ScoreValues>, formData: FormData) => Promise<FormStatus<ScoreValues>>;
}

/** The ranking score, 0 to 100: among offers in stock at the same price, the higher one first. */
export function ScoreForm({ score, version, action }: ScoreFormProps) {
  const t = useTranslations('admin.sellers.score');
  const [state, formAction] = useActionState(action, IDLE);
  const values = state.status === 'error' ? state.values : {};
  const fields = state.status === 'error' ? state.fields : {};

  return (
    <form action={formAction} className="space-y-4">
      <FormError state={state} />
      {state.status === 'success' && <FormSuccess>{t('saved')}</FormSuccess>}
      <input type="hidden" name="version" value={version} />
      <div className="flex flex-wrap items-end gap-3">
        <TextField
          name="score"
          label={t('label')}
          error={fields.score}
          defaultValue={values.score ?? String(score)}
          type="number"
          inputMode="numeric"
          dir="ltr"
          min={0}
          max={100}
          step={1}
          className="w-32"
          required
        />
        <SubmitButton variant="outline">{t('submit')}</SubmitButton>
      </div>
    </form>
  );
}
