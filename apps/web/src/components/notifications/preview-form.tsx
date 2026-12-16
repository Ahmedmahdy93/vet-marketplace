'use client';

import { Eye } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { FormError } from '@/components/forms/form-messages';
import { SelectField } from '@/components/forms/select-field';
import { SubmitButton } from '@/components/forms/submit-button';
import { TextField } from '@/components/forms/text-field';
import type { Language } from '@/lib/catalog/forms';
import type { PreviewState } from '@/lib/notifications/actions';

interface PreviewFormProps {
  /** The languages the saved template has text in. */
  languages: readonly Language[];
  /** The values the message kind carries; left empty, the API's samples fill them. */
  params: readonly string[];
  action: (state: PreviewState, formData: FormData) => Promise<PreviewState>;
}

/** Renders the saved template in one language: what a person would read, with sample or typed values. */
export function PreviewForm({ languages, params, action }: PreviewFormProps) {
  const t = useTranslations('admin.notifications.templates.preview');
  const [state, formAction] = useActionState(action, { status: 'idle' });
  const values = state.status === 'idle' ? {} : state.values;
  const fields = state.status === 'error' ? state.fields : {};
  const shown = state.status === 'success' ? state.preview : undefined;
  const language = languages.find((candidate) => candidate.code === shown?.languageCode);

  return (
    <div className="space-y-4">
      <form action={formAction} className="space-y-4">
        <FormError state={state} />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <SelectField
            name="language"
            label={t('language')}
            error={fields.language}
            defaultValue={values.language ?? languages[0]?.code ?? ''}
          >
            {languages.map((candidate) => (
              <option key={candidate.code} value={candidate.code}>
                {candidate.nativeName}
              </option>
            ))}
          </SelectField>
          {params.map((param) => (
            <TextField
              key={param}
              name={`values.${param}`}
              label={param}
              error={fields[`values.${param}`]}
              defaultValue={values[`values.${param}`] ?? ''}
              dir="auto"
              autoComplete="off"
            />
          ))}
        </div>
        <SubmitButton variant="outline">
          <Eye aria-hidden="true" />
          {t('submit')}
        </SubmitButton>
      </form>
      {shown !== undefined && (
        <div
          dir={language?.direction}
          lang={shown.languageCode}
          className="space-y-3 rounded-xl border bg-muted/40 p-4"
        >
          {shown.subject !== null && (
            <p className="text-title">
              <span className="text-caption text-muted-foreground">{t('subject')}: </span>
              {shown.subject}
            </p>
          )}
          <p className="text-body whitespace-pre-wrap">{shown.body}</p>
          {shown.whatsapp !== null && (
            <dl dir="ltr" className="space-y-1 rounded-md border bg-background p-3 text-body-sm">
              <div>
                <dt className="inline text-caption text-muted-foreground">
                  {t('whatsappTemplate')}:{' '}
                </dt>
                <dd className="inline text-code">
                  {shown.whatsapp.templateName} ({shown.whatsapp.languageCode})
                </dd>
              </div>
              <div>
                <dt className="inline text-caption text-muted-foreground">
                  {t('whatsappValues')}:{' '}
                </dt>
                <dd className="inline">{shown.whatsapp.parameters.join(' · ')}</dd>
              </div>
            </dl>
          )}
        </div>
      )}
    </div>
  );
}
