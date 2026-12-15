'use client';

import { useTranslations } from 'next-intl';
import { useId } from 'react';
import { NativeSelect } from '@/components/ui/native-select';
import type { ColumnMapping } from '@/lib/csv-import';

interface ColumnMapperProps {
  /** The template's columns, in its order. */
  expected: readonly string[];
  /** The file's columns. */
  found: readonly string[];
  mapping: ColumnMapping;
  onChange: (column: string, source: string | undefined) => void;
  disabled?: boolean | undefined;
}

/**
 * Which column of the file feeds each column of the template, when the file's header is not
 * the template's. Matching names are paired beforehand; the rest is chosen here, and a template
 * column left without a source is left out of the file that is sent.
 */
export function ColumnMapper({ expected, found, mapping, onChange, disabled }: ColumnMapperProps) {
  const t = useTranslations('csvImport.mapping');
  const id = useId();
  const unmatched = found.filter((column) => !Object.values(mapping).includes(column));
  return (
    <div className="space-y-3 rounded-xl border border-dashed p-4">
      <div>
        <p className="text-label">{t('title')}</p>
        <p className="mt-1 text-caption text-muted-foreground">{t('intro')}</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-body-sm">
          <thead>
            <tr className="border-b">
              <th scope="col" className="py-2 pe-3 text-start text-label">
                {t('expected')}
              </th>
              <th scope="col" className="py-2 text-start text-label">
                {t('source')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {expected.map((column, index) => {
              const selectId = `${id}-${String(index)}`;
              return (
                <tr key={column}>
                  <td className="py-2 pe-3">
                    <label htmlFor={selectId} dir="ltr" className="text-code">
                      {column}
                    </label>
                  </td>
                  <td className="py-2">
                    <NativeSelect
                      id={selectId}
                      value={mapping[column] ?? ''}
                      disabled={disabled}
                      onChange={(event) => {
                        onChange(
                          column,
                          event.target.value === '' ? undefined : event.target.value,
                        );
                      }}
                    >
                      <option value="">{t('leaveOut')}</option>
                      {found.map((source) => (
                        <option key={source} value={source}>
                          {source}
                        </option>
                      ))}
                    </NativeSelect>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {unmatched.length > 0 && (
        <p className="text-caption text-muted-foreground">
          {t('dropped', { count: unmatched.length, columns: unmatched.join(', ') })}
        </p>
      )}
    </div>
  );
}
