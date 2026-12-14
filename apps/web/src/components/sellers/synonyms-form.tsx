'use client';

import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { FormError, FormSuccess } from '@/components/forms/form-messages';
import { SelectField } from '@/components/forms/select-field';
import { SubmitButton } from '@/components/forms/submit-button';
import { TextField } from '@/components/forms/text-field';
import { type FormStatus, IDLE } from '@/lib/forms';
import type { SynonymValues } from '@/lib/sellers/actions';

interface SynonymsFormProps {
  languages: readonly { readonly code: string; readonly name: string }[];
  /** The language the page shows, chosen by default. */
  language: string;
  action: (
    state: FormStatus<SynonymValues>,
    formData: FormData,
  ) => Promise<FormStatus<SynonymValues>>;
}

/** Adds a group of words buyers use for one another; the box clears once the group is in. */
export function SynonymsForm({ languages, language, action }: SynonymsFormProps) {
  const t = useTranslations('admin.search.synonyms');
  const [state, formAction] = useActionState(action, IDLE);
  const values = state.status === 'error' ? state.values : {};
  const fields = state.status === 'error' ? state.fields : {};

  return (
    <form
      action={formAction}
      className="space-y-4"
      key={state.status === 'success' ? 'done' : 'edit'}
    >
      <FormError state={state} />
      {state.status === 'success' && <FormSuccess>{t('added')}</FormSuccess>}
      <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
        <SelectField
          name="language"
          label={t('language')}
          error={fields.language}
          defaultValue={values.language ?? language}
        >
          {languages.map((option) => (
            <option key={option.code} value={option.code}>
              {option.name}
            </option>
          ))}
        </SelectField>
        <TextField
          name="words"
          label={t('words')}
          description={t('wordsHint')}
          error={fields.words}
          defaultValue={values.words ?? ''}
          dir="auto"
          autoComplete="off"
          required
        />
      </div>
      <SubmitButton variant="outline">{t('submit')}</SubmitButton>
    </form>
  );
}
