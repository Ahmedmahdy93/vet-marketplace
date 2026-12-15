'use client';

import { useTranslations } from 'next-intl';
import { CsvImportForm } from '@/components/forms/csv-import-form';
import type { ImportOutcome } from '@/lib/csv-import';
import { OFFER_IMPORT_INVALID, type OfferImportResult } from '@/lib/seller/forms';
import type { UploadRequest } from '@/lib/uploads/request';

interface OfferImportFormProps {
  /** Asks the API for a signed upload policy; bound to the page's locale. */
  request: (contentType: string, sizeBytes: number) => Promise<UploadRequest>;
  /** Runs the import of the uploaded file; bound to the page's locale and store. */
  run: (uploadKey: string, mode: string) => Promise<ImportOutcome<OfferImportResult>>;
}

const COUNTS = ['rows', 'created', 'updated', 'unchanged'] as const;

/** The store's offers file, through the shared CSV form. */
export function OfferImportForm({ request, run }: OfferImportFormProps) {
  const counts = useTranslations('csvImport.counts');
  return (
    <CsvImportForm
      request={request}
      run={run}
      countsOf={(result) => COUNTS.map((key) => ({ label: counts(key), value: result[key] }))}
      invalidCode={OFFER_IMPORT_INVALID}
    />
  );
}
