'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Link } from '@/i18n/navigation';
import {
  type Language,
  TERM_RULES,
  type TermFilter,
  type TermKind,
  termsPath,
} from '@/lib/catalog/forms';

interface TermFilterFormProps {
  kind: TermKind;
  filter: TermFilter;
  languages: readonly Language[];
}

/** A GET form: the filters live in the URL, so a filtered list can be shared. */
export function TermFilterForm({ kind, filter, languages }: TermFilterFormProps) {
  const t = useTranslations('admin.catalog.terms.filters');
  const locale = useLocale();
  return (
    <form
      method="get"
      action={`/${locale}${termsPath(kind)}`}
      className="grid gap-4 rounded-xl border bg-card p-4 sm:grid-cols-3"
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor="term-q" className="text-label">
          {t('q')}
        </label>
        <Input id="term-q" name="q" defaultValue={filter.q ?? ''} maxLength={80} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="term-missing" className="text-label">
          {t('missingLanguage')}
        </label>
        <NativeSelect
          id="term-missing"
          name="missingLanguage"
          defaultValue={filter.missingLanguage ?? ''}
        >
          <option value="">{t('anyLanguage')}</option>
          {languages.map((language) => (
            <option key={language.code} value={language.code}>
              {language.nativeName}
            </option>
          ))}
        </NativeSelect>
      </div>
      {TERM_RULES[kind].softDelete && (
        <label className="flex items-center gap-3 self-end py-2.5 text-body">
          <input
            type="checkbox"
            name="includeDeleted"
            value="true"
            defaultChecked={filter.includeDeleted === 'true'}
            className="size-5 accent-primary"
          />
          {t('includeDeleted')}
        </label>
      )}
      <div className="flex flex-wrap gap-2 sm:col-span-3">
        <Button type="submit" variant="outline" size="sm">
          {t('apply')}
        </Button>
        <Link href={termsPath(kind)} className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
          {t('clear')}
        </Link>
      </div>
    </form>
  );
}
