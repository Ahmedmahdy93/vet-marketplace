'use client';

import { useTranslations } from 'next-intl';
import { useActionState, useState } from 'react';
import { FilePicker, type PickedFile } from '@/components/forms/file-picker';
import { FormError } from '@/components/forms/form-messages';
import { SelectField } from '@/components/forms/select-field';
import { SubmitButton } from '@/components/forms/submit-button';
import { type FormStatus, IDLE } from '@/lib/forms';
import {
  DOCUMENT_KINDS,
  DOCUMENT_TYPES,
  type DocumentValues,
  MAX_DOCUMENT_BYTES,
} from '@/lib/organizations/forms';
import type { UploadRequest } from '@/lib/uploads/request';

interface DocumentFormProps {
  /** `requestDocumentUpload` with the page's locale bound. */
  requestUpload: (contentType: string, sizeBytes: number) => Promise<UploadRequest>;
  /** `attachDocument` with the locale and the organization bound. */
  action: (
    state: FormStatus<DocumentValues>,
    formData: FormData,
  ) => Promise<FormStatus<DocumentValues>>;
}

/**
 * Adds one paper for verification: what it is and the file, which goes straight to the bucket
 * when it is picked. The page renders the form again (a new `key`) once the paper is listed.
 */
export function DocumentForm({ requestUpload, action }: DocumentFormProps) {
  const t = useTranslations('organizations.verification.add');
  const tKinds = useTranslations('organizations.verification.kinds');
  const [state, formAction] = useActionState(action, IDLE);
  const [file, setFile] = useState<PickedFile | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const values = state.status === 'error' ? state.values : {};
  const fields = state.status === 'error' ? state.fields : {};
  return (
    <form action={formAction} className="space-y-4">
      <SelectField
        name="kind"
        label={t('kind')}
        error={fields.kind}
        defaultValue={values.kind ?? DOCUMENT_KINDS[0]}
      >
        {DOCUMENT_KINDS.map((kind) => (
          <option key={kind} value={kind}>
            {tKinds(kind)}
          </option>
        ))}
      </SelectField>
      <FilePicker
        name="uploadKey"
        label={t('file')}
        types={DOCUMENT_TYPES}
        maxBytes={MAX_DOCUMENT_BYTES}
        file={file}
        onChange={setFile}
        onBusy={setBusy}
        requestUpload={requestUpload}
        error={fields.uploadKey}
      />
      <FormError state={state} />
      <SubmitButton disabled={busy || file === undefined}>{t('submit')}</SubmitButton>
    </form>
  );
}
