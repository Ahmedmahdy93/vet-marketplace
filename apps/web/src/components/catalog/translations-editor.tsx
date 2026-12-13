'use client';

import { useTranslations } from 'next-intl';
import { TextField } from '@/components/forms/text-field';
import { TextareaField } from '@/components/forms/textarea-field';
import { Badge } from '@/components/ui/badge';
import {
  type Language,
  MAX_SLUG_LENGTH,
  type TranslationField,
  translationField,
  type TranslationsValues,
} from '@/lib/catalog/forms';

interface TranslationsEditorProps {
  /** In column order: the page's language first. */
  languages: readonly Language[];
  values: TranslationsValues;
  /** Which texts the entity has: a brand has no description, a species no address. */
  fields: readonly TranslationField[];
  /** The API's field errors, keyed `translations.<lang>.<field>`. */
  errors: Readonly<Record<string, string>>;
  limits: { readonly name: number; readonly description: number };
  /** Languages the API says the entity has no text in yet. */
  missing?: readonly string[] | undefined;
}

/**
 * Every language side by side, one column each, so a translator sees the source while typing.
 * Each column's boxes read in that language's direction; the labels stay in the page's.
 */
export function TranslationsEditor({
  languages,
  values,
  fields,
  errors,
  limits,
  missing = [],
}: TranslationsEditorProps) {
  const t = useTranslations('admin.catalog.translations');
  const tLanguages = useTranslations('admin.catalog.languages');
  return (
    <div className="grid gap-6 md:grid-cols-2">
      {languages.map((language) => {
        const text = values[language.code] ?? {};
        const field = (name: TranslationField) => translationField(language.code, name);
        return (
          <fieldset key={language.code} className="min-w-0 space-y-4 rounded-xl border p-4">
            <legend className="flex flex-wrap items-center gap-2 px-1">
              <span className="text-title">{language.nativeName}</span>
              <span dir="ltr" className="text-code text-muted-foreground">
                {language.code}
              </span>
              {language.requiredForPublish && (
                <Badge variant="outline">{tLanguages('required')}</Badge>
              )}
              {missing.includes(language.code) && (
                <Badge variant="warning">{tLanguages('missing')}</Badge>
              )}
            </legend>
            <TextField
              name={field('name')}
              label={t('name')}
              error={errors[field('name')]}
              defaultValue={text.name ?? ''}
              dir={language.direction}
              lang={language.code}
              maxLength={limits.name}
              autoComplete="off"
            />
            {fields.includes('description') && (
              <TextareaField
                name={field('description')}
                label={t('description')}
                description={t('descriptionHint')}
                error={errors[field('description')]}
                defaultValue={text.description ?? ''}
                dir={language.direction}
                lang={language.code}
                rows={5}
                maxLength={limits.description}
              />
            )}
            {fields.includes('slug') && (
              <TextField
                name={field('slug')}
                label={t('slug')}
                description={t('slugHint')}
                error={errors[field('slug')]}
                defaultValue={text.slug ?? ''}
                dir="auto"
                lang={language.code}
                maxLength={MAX_SLUG_LENGTH}
                autoComplete="off"
                spellCheck={false}
              />
            )}
          </fieldset>
        );
      })}
    </div>
  );
}
