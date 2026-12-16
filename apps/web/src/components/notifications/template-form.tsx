'use client';

import { useTranslations } from 'next-intl';
import { useActionState, useId } from 'react';
import { FormError, FormSuccess } from '@/components/forms/form-messages';
import { SelectField } from '@/components/forms/select-field';
import { SubmitButton } from '@/components/forms/submit-button';
import { TextField } from '@/components/forms/text-field';
import { TextareaField } from '@/components/forms/textarea-field';
import type { Language } from '@/lib/catalog/forms';
import { type FormStatus, IDLE } from '@/lib/forms';
import {
  CHANNELS,
  channelsOf,
  MAX_BODY_LENGTH,
  MAX_SUBJECT_LENGTH,
  MAX_TEMPLATE_DESCRIPTION_LENGTH,
  MAX_WHATSAPP_NAME_LENGTH,
  type NotificationTemplate,
  REVIEW_STATUSES,
  type TemplateValues,
  templateValuesOf,
  translationField,
} from '@/lib/notifications/forms';

interface TemplateFormProps {
  template: NotificationTemplate;
  /** The editor's languages, the page's first; one the platform no longer lists is still shown. */
  languages: readonly Language[];
  /** Operations staff read; administrators change. */
  readOnly: boolean;
  action: (
    state: FormStatus<TemplateValues>,
    formData: FormData,
  ) => Promise<FormStatus<TemplateValues>>;
}

/**
 * One template: whether it goes out and through which channels, then the words in every
 * language side by side. The texts are ICU messages that may use the values the kind carries;
 * the API refuses a text that does not compile or names a value the kind does not have, and an
 * enabled template must have every required language, a subject for email and an approved Meta
 * template for WhatsApp. Field names match the API's pointers, so each error lands under its box.
 */
export function TemplateForm({ template, languages, readOnly, action }: TemplateFormProps) {
  const t = useTranslations('admin.notifications.templates.form');
  const tChannels = useTranslations('admin.notifications.channels');
  const id = useId();
  const [state, formAction] = useActionState(action, IDLE);
  const values: TemplateValues = templateValuesOf(template);
  if (state.status === 'error') {
    for (const [key, typed] of Object.entries(state.values))
      if (typed !== undefined) values[key] = typed;
  }
  const fields = state.status === 'error' ? state.fields : {};
  const channels = channelsOf(values);
  const value = (key: string): string => values[key] ?? '';

  return (
    <form action={formAction} className="space-y-6">
      <FormError state={state} />
      {state.status === 'success' && <FormSuccess>{t('saved')}</FormSuccess>}
      <input type="hidden" name="version" value={template.version} />

      <fieldset disabled={readOnly} className="space-y-4 rounded-xl border p-4">
        <legend className="px-1 text-title">{t('settings')}</legend>
        <TextField
          name="description"
          label={t('description')}
          error={fields.description}
          defaultValue={value('description')}
          maxLength={MAX_TEMPLATE_DESCRIPTION_LENGTH}
        />
        <div className="flex items-start gap-3 rounded-md border p-3">
          <input
            id={`${id}-enabled`}
            type="checkbox"
            name="enabled"
            defaultChecked={values.enabled === 'true'}
            aria-describedby={`${id}-enabled-hint`}
            className="mt-0.5 size-5 accent-primary"
          />
          <div>
            <label htmlFor={`${id}-enabled`} className="block text-body">
              {t('enabled')}
            </label>
            <p id={`${id}-enabled-hint`} className="text-caption text-muted-foreground">
              {t('enabledHint')}
            </p>
          </div>
        </div>
        <div className="space-y-2">
          <p className="text-label">{t('channels')}</p>
          <div className="flex flex-wrap gap-3">
            {CHANNELS.map((channel) => (
              <label key={channel} className="flex items-center gap-2 rounded-md border px-3 py-2">
                <input
                  type="checkbox"
                  name="channels"
                  value={channel}
                  defaultChecked={channels.includes(channel)}
                  className="size-5 accent-primary"
                />
                <span className="text-body">{tChannels(channel)}</span>
              </label>
            ))}
          </div>
          {fields.channels !== undefined && (
            <p role="alert" className="text-caption text-destructive">
              {fields.channels}
            </p>
          )}
        </div>
        <div className="rounded-md bg-muted/40 p-3 text-body-sm">
          <p className="text-label">{t('params')}</p>
          <p className="mt-1 text-muted-foreground">{t('paramsHint')}</p>
          <p dir="ltr" className="mt-2 flex flex-wrap gap-2 text-start">
            {template.params.map((param) => (
              <code key={param} className="rounded bg-background px-1.5 py-0.5 text-code">
                {`{${param}}`}
              </code>
            ))}
          </p>
        </div>
      </fieldset>

      <div className="grid gap-4 lg:grid-cols-2">
        {languages.map((language) => {
          const field = (name: Parameters<typeof translationField>[1]) =>
            translationField(language.code, name);
          return (
            <fieldset
              key={language.code}
              disabled={readOnly}
              className="min-w-0 space-y-4 rounded-xl border p-4"
            >
              <legend className="flex items-baseline gap-2 px-1">
                <span className="text-title">{language.nativeName}</span>
                <span dir="ltr" className="text-code text-muted-foreground">
                  {language.code}
                </span>
              </legend>
              <TextField
                name={field('subject')}
                label={t('subject')}
                description={t('subjectHint')}
                error={fields[field('subject')]}
                defaultValue={value(field('subject'))}
                dir={language.direction}
                lang={language.code}
                maxLength={MAX_SUBJECT_LENGTH}
              />
              <TextareaField
                name={field('body')}
                label={t('body')}
                description={t('bodyHint')}
                error={fields[field('body')]}
                defaultValue={value(field('body'))}
                dir={language.direction}
                lang={language.code}
                rows={6}
                maxLength={MAX_BODY_LENGTH}
              />
              <div className="space-y-3 rounded-md border border-dashed p-3">
                <p className="text-label">{t('whatsapp.title')}</p>
                <p className="text-caption text-muted-foreground">{t('whatsapp.hint')}</p>
                <TextField
                  name={field('whatsapp.templateName')}
                  label={t('whatsapp.templateName')}
                  error={fields[field('whatsapp.templateName')]}
                  defaultValue={value(field('whatsapp.templateName'))}
                  dir="ltr"
                  maxLength={MAX_WHATSAPP_NAME_LENGTH}
                  autoComplete="off"
                />
                <div className="grid gap-3 sm:grid-cols-2">
                  <TextField
                    name={field('whatsapp.languageCode')}
                    label={t('whatsapp.languageCode')}
                    description={t('whatsapp.languageCodeHint')}
                    error={fields[field('whatsapp.languageCode')]}
                    defaultValue={value(field('whatsapp.languageCode'))}
                    dir="ltr"
                    maxLength={10}
                    autoComplete="off"
                  />
                  <SelectField
                    name={field('whatsapp.reviewStatus')}
                    label={t('whatsapp.reviewStatus')}
                    error={fields[field('whatsapp.reviewStatus')]}
                    defaultValue={value(field('whatsapp.reviewStatus')) || 'pending'}
                  >
                    {REVIEW_STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {t(`whatsapp.reviewStatuses.${status}`)}
                      </option>
                    ))}
                  </SelectField>
                </div>
                <TextField
                  name={field('whatsapp.parameters')}
                  label={t('whatsapp.parameters')}
                  description={t('whatsapp.parametersHint')}
                  error={fields[field('whatsapp.parameters')]}
                  defaultValue={value(field('whatsapp.parameters'))}
                  dir="ltr"
                  autoComplete="off"
                />
              </div>
            </fieldset>
          );
        })}
      </div>

      {!readOnly && <SubmitButton>{t('submit')}</SubmitButton>}
    </form>
  );
}
