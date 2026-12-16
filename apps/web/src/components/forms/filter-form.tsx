'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId } from 'react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Link } from '@/i18n/navigation';

/** A choice among values, with an empty "any" option first. */
export interface FilterSelect {
  readonly kind: 'select';
  readonly name: string;
  readonly label: string;
  /** The value in the URL now; empty for any. */
  readonly value: string;
  readonly anyLabel: string;
  readonly options: readonly { readonly value: string; readonly label: string }[];
}

/** A typed value such as a day, a month or a number. */
export interface FilterInput {
  readonly kind: 'input';
  readonly name: string;
  readonly label: string;
  readonly value: string;
  readonly type: 'text' | 'date' | 'month';
  /** For numbers and ids, which read left to right in both languages. */
  readonly ltr?: boolean;
  readonly pattern?: string;
  readonly placeholder?: string;
  readonly maxLength?: number;
}

export type FilterField = FilterSelect | FilterInput;

interface FilterFormProps {
  /** The list's own path, without the locale. */
  path: string;
  /** Labels and options come translated from the page. */
  fields: readonly FilterField[];
  /** Filters the form keeps without showing them, such as the store a link chose. */
  hidden?: Readonly<Record<string, string | undefined>> | undefined;
}

/**
 * A GET form for any list: the filters live in the URL, so a filtered list can be shared, paged
 * and reloaded, and "Clear" is a plain link back to the list.
 */
export function FilterForm({ path, fields, hidden = {} }: FilterFormProps) {
  const t = useTranslations('filters');
  const locale = useLocale();
  const id = useId();
  return (
    <form
      method="get"
      action={`/${locale}${path}`}
      className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-4"
    >
      {Object.entries(hidden).map(([name, value]) =>
        value === undefined || value === '' ? null : (
          <input key={name} type="hidden" name={name} value={value} />
        ),
      )}
      {fields.map((field) => (
        <div key={field.name} className="flex min-w-40 flex-1 flex-col gap-1.5 sm:flex-none">
          <label htmlFor={`${id}-${field.name}`} className="text-label">
            {field.label}
          </label>
          {field.kind === 'select' ? (
            <NativeSelect id={`${id}-${field.name}`} name={field.name} defaultValue={field.value}>
              <option value="">{field.anyLabel}</option>
              {field.options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </NativeSelect>
          ) : (
            <Input
              id={`${id}-${field.name}`}
              name={field.name}
              type={field.type}
              defaultValue={field.value}
              dir={field.ltr === true ? 'ltr' : undefined}
              pattern={field.pattern}
              placeholder={field.placeholder}
              maxLength={field.maxLength}
            />
          )}
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="outline" size="sm">
          {t('apply')}
        </Button>
        <Link href={path} className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
          {t('clear')}
        </Link>
      </div>
    </form>
  );
}
