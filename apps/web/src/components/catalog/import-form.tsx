'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { CsvImportForm } from '@/components/forms/csv-import-form';
import { NativeSelect } from '@/components/ui/native-select';
import { Link } from '@/i18n/navigation';
import {
  CATALOG_IMPORT_INVALID,
  IMPORT_TARGETS,
  type ImportMode,
  type ImportResult,
  type ImportTarget,
  TARGET_KEYS,
} from '@/lib/catalog/csv';
import { imageFetchesPath } from '@/lib/catalog/ops';
import type { ImportOutcome } from '@/lib/csv-import';
import type { UploadRequest } from '@/lib/uploads/request';

interface ImportFormProps {
  /** Asks the API for a signed upload policy; bound to the page's locale. */
  request: (contentType: string, sizeBytes: number) => Promise<UploadRequest>;
  /** Runs the import of the uploaded file; bound to the page's locale. */
  run: (
    target: ImportTarget,
    uploadKey: string,
    mode: ImportMode,
  ) => Promise<ImportOutcome<ImportResult>>;
  /** Each target's template header, for mapping a file whose columns are named otherwise. */
  columns: Readonly<Partial<Record<ImportTarget, readonly string[]>>>;
}

const COUNTS = [
  'rows',
  'created',
  'updated',
  'unchanged',
  'published',
  'unpublished',
  'imagesQueued',
] as const;

/** The catalog's import: products or one kind of term, through the shared CSV form. */
export function ImportForm({ request, run, columns }: ImportFormProps) {
  const t = useTranslations('admin.catalog.imports');
  const counts = useTranslations('csvImport.counts');
  const format = useFormatter();
  const id = useId();
  const [target, setTarget] = useState<ImportTarget>('products');

  return (
    <CsvImportForm
      key={target}
      request={request}
      run={(uploadKey, mode) => run(target, uploadKey, mode)}
      countsOf={(result) =>
        COUNTS.filter((key) => key !== 'imagesQueued' || target === 'products').map((key) => ({
          label: counts(key),
          value: result[key],
        }))
      }
      invalidCode={CATALOG_IMPORT_INVALID}
      warningsOf={(result) => result.warnings}
      resultOf={(result) =>
        result.imagesQueued > 0 && (
          <p className="mt-2">
            <Link href={imageFetchesPath()} className="underline">
              {t('imagesQueued', {
                count: result.imagesQueued,
                n: format.number(result.imagesQueued, 'integer'),
              })}
            </Link>
          </p>
        )
      }
      columns={columns[target]}
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-target`} className="text-label">
          {t('form.target')}
        </label>
        <NativeSelect
          id={`${id}-target`}
          name="target"
          value={target}
          onChange={(event) => {
            const value = event.target.value;
            if ((IMPORT_TARGETS as readonly string[]).includes(value)) {
              setTarget(value as ImportTarget);
            }
          }}
        >
          {IMPORT_TARGETS.map((option) => (
            <option key={option} value={option}>
              {t(`targets.${TARGET_KEYS[option]}`)}
            </option>
          ))}
        </NativeSelect>
      </div>
    </CsvImportForm>
  );
}
