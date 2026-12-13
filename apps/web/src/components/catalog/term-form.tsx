'use client';

import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { TranslationsEditor } from '@/components/catalog/translations-editor';
import { FormError, FormSuccess } from '@/components/forms/form-messages';
import { SelectField } from '@/components/forms/select-field';
import { SubmitButton } from '@/components/forms/submit-button';
import { TextField } from '@/components/forms/text-field';
import {
  type Language,
  MAX_TERM_DESCRIPTION_LENGTH,
  MAX_TERM_NAME_LENGTH,
  TERM_RULES,
  type TermFormValues,
  type TermKind,
  type TranslationField,
} from '@/lib/catalog/forms';
import { type FormStatus, IDLE } from '@/lib/forms';

export interface TermFormProps {
  kind: TermKind;
  languages: readonly Language[];
  /** Top-level categories a category may sit under; empty for the other kinds. */
  parents: readonly { readonly id: string; readonly name: string }[];
  /** Absent for a new term. */
  term?:
    | (TermFormValues & { readonly version: number; readonly missingLanguages: readonly string[] })
    | undefined;
  action: (
    state: FormStatus<TermFormValues>,
    formData: FormData,
  ) => Promise<FormStatus<TermFormValues>>;
  /** Operations staff see the values; only administrators change them. */
  readOnly?: boolean | undefined;
}

const EMPTY: TermFormValues = { code: '', parentId: '', position: '', translations: {} };

/** One term in every language, with the fields its kind has. */
export function TermForm({
  kind,
  languages,
  parents,
  term,
  action,
  readOnly = false,
}: TermFormProps) {
  const t = useTranslations('admin.catalog.terms.form');
  const [state, formAction] = useActionState(action, IDLE);
  const rules = TERM_RULES[kind];
  const saved = term ?? EMPTY;
  const values: TermFormValues = state.status === 'error' ? { ...saved, ...state.values } : saved;
  const fields = state.status === 'error' ? state.fields : {};
  const textFields: TranslationField[] = [
    'name',
    ...(rules.description ? (['description'] as const) : []),
    ...(rules.slug ? (['slug'] as const) : []),
  ];

  return (
    <form action={formAction} className="space-y-6">
      <FormError state={state} />
      {state.status === 'success' && <FormSuccess>{t('saved')}</FormSuccess>}
      <fieldset disabled={readOnly} className="space-y-6">
        {term !== undefined && <input type="hidden" name="version" value={term.version} />}
        {(rules.code || rules.parent) && (
          <div className="grid gap-4 sm:grid-cols-2">
            {rules.code &&
              (term === undefined ? (
                <TextField
                  name="code"
                  label={t('code')}
                  description={t('codeHint')}
                  error={fields.code}
                  defaultValue={values.code}
                  dir="ltr"
                  pattern="[a-zA-Z][a-zA-Z0-9_]{0,30}"
                  maxLength={31}
                  autoComplete="off"
                  spellCheck={false}
                  required
                />
              ) : (
                <div className="flex flex-col gap-1.5">
                  <p className="text-label">{t('code')}</p>
                  <p dir="ltr" className="text-code text-start">
                    {values.code}
                  </p>
                  <p className="text-caption text-muted-foreground">{t('codeFixed')}</p>
                </div>
              ))}
            {rules.parent && (
              <>
                <SelectField
                  name="parentId"
                  label={t('parent')}
                  description={t('parentHint')}
                  error={fields.parentId}
                  defaultValue={values.parentId}
                >
                  <option value="">{t('topLevel')}</option>
                  {parents.map((parent) => (
                    <option key={parent.id} value={parent.id}>
                      {parent.name}
                    </option>
                  ))}
                </SelectField>
                <TextField
                  name="position"
                  label={t('position')}
                  description={t('positionHint')}
                  error={fields.position}
                  defaultValue={values.position}
                  type="number"
                  inputMode="numeric"
                  dir="ltr"
                  min={0}
                  max={1_000_000}
                  step={1}
                />
              </>
            )}
          </div>
        )}
        <TranslationsEditor
          languages={languages}
          values={values.translations}
          fields={textFields}
          errors={fields}
          limits={{ name: MAX_TERM_NAME_LENGTH, description: MAX_TERM_DESCRIPTION_LENGTH }}
          missing={term?.missingLanguages}
        />
        {fields.translations !== undefined && (
          <p className="text-caption text-destructive">{fields.translations}</p>
        )}
        {!readOnly && <SubmitButton>{t(term === undefined ? 'create' : 'save')}</SubmitButton>}
      </fieldset>
    </form>
  );
}
