'use client';

import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { FormError, FormSuccess } from '@/components/forms/form-messages';
import { SubmitButton } from '@/components/forms/submit-button';
import { TextareaField } from '@/components/forms/textarea-field';
import { type FormStatus, IDLE } from '@/lib/forms';
import type { StopWordsValues } from '@/lib/sellers/actions';

interface StopWordsFormProps {
  /** One word per line, as the box shows them. */
  words: string;
  action: (
    state: FormStatus<StopWordsValues>,
    formData: FormData,
  ) => Promise<FormStatus<StopWordsValues>>;
  readOnly?: boolean | undefined;
}

/** A language's stop words, replaced as one list. */
export function StopWordsForm({ words, action, readOnly = false }: StopWordsFormProps) {
  const t = useTranslations('admin.search.stopWords');
  const [state, formAction] = useActionState(action, IDLE);
  const values = state.status === 'error' ? state.values : {};
  const fields = state.status === 'error' ? state.fields : {};

  return (
    <form action={formAction} className="space-y-4">
      <FormError state={state} />
      {state.status === 'success' && <FormSuccess>{t('saved')}</FormSuccess>}
      <fieldset disabled={readOnly} className="space-y-4">
        <TextareaField
          name="words"
          label={t('label')}
          description={t('hint')}
          error={fields.words}
          defaultValue={values.words ?? words}
          dir="auto"
          rows={10}
          spellCheck={false}
        />
        {!readOnly && <SubmitButton variant="outline">{t('submit')}</SubmitButton>}
      </fieldset>
    </form>
  );
}
