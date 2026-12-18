'use client';

import { FileUp, LoaderCircle, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ChangeEvent, useId, useState } from 'react';
import { useProblemMessage } from '@/components/forms/form-messages';
import { Button } from '@/components/ui/button';
import type { UploadRequest } from '@/lib/uploads/request';

export interface PickedFile {
  /** The upload's key in the bucket, sent with the form. */
  readonly key: string;
  readonly name: string;
}

interface FilePickerProps {
  /** The hidden field the key travels in. */
  name: string;
  label: string;
  /** PDFs and pictures: what the hint and the wrong-type message name. */
  types: readonly string[];
  maxBytes: number;
  file: PickedFile | undefined;
  onChange: (file: PickedFile | undefined) => void;
  onBusy: (busy: boolean) => void;
  /** Asks the API for a signed upload policy for the file; bound to the page's locale. */
  requestUpload: (contentType: string, sizeBytes: number) => Promise<UploadRequest>;
  /** The API's message for the key from the last submit. */
  error?: string | undefined;
}

const MEBIBYTE = 1_048_576;

/**
 * Picks one PDF or picture and sends it straight to the bucket with the policy the API signs, so
 * the file never passes through the web server. The key travels as a hidden field, so a failed
 * submit keeps it; the API checks the key when the form arrives.
 */
export function FilePicker({
  name,
  label,
  types,
  maxBytes,
  file,
  onChange,
  onBusy,
  requestUpload,
  error,
}: FilePickerProps) {
  const t = useTranslations('filePicker');
  const problemMessage = useProblemMessage();
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | undefined>(undefined);
  const size = String(maxBytes / MEBIBYTE);

  const upload = async (picked: File): Promise<PickedFile | string> => {
    if (!types.includes(picked.type)) return t('wrongType');
    if (picked.size > maxBytes) return t('tooLarge', { size });
    let requested: UploadRequest;
    try {
      requested = await requestUpload(picked.type, picked.size);
    } catch {
      // The Server Action itself failed (the connection dropped, a new release): no slot.
      return t('uploadFailed');
    }
    if (!requested.ok) return problemMessage(requested.problem);
    const { policy } = requested;
    const body = new FormData();
    for (const [field, value] of Object.entries(policy.fields)) body.append(field, value);
    body.append('file', picked);
    let response: Response;
    try {
      response = await fetch(policy.url, { method: 'POST', body });
    } catch {
      return t('uploadFailed');
    }
    if (!response.ok) return t('uploadFailed');
    return { key: policy.key, name: picked.name };
  };

  const working = (value: boolean) => {
    setBusy(value);
    onBusy(value);
  };

  const onPick = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0];
    event.target.value = '';
    if (picked === undefined) return;
    setFailure(undefined);
    working(true);
    void upload(picked)
      .then((result) => {
        if (typeof result === 'string') setFailure(result);
        else onChange(result);
      })
      .finally(() => {
        working(false);
      });
  };

  const message = failure ?? error;
  return (
    <div className="space-y-2">
      <input type="hidden" name={name} value={file?.key ?? ''} />
      <p id={`${id}-label`} className="text-label">
        {label}
      </p>
      {file === undefined ? (
        <label
          className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-md border border-input bg-background px-4 text-label hover:bg-accent has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50"
          aria-describedby={`${id}-hint`}
        >
          {busy ? (
            <LoaderCircle aria-hidden="true" className="size-5 animate-spin" />
          ) : (
            <FileUp aria-hidden="true" className="size-5" />
          )}
          {busy ? t('uploading') : t('pick')}
          <input
            type="file"
            accept={types.join(',')}
            className="sr-only"
            disabled={busy}
            onChange={onPick}
            aria-labelledby={`${id}-label`}
          />
        </label>
      ) : (
        <p className="flex items-center gap-2 text-body-sm">
          <span dir="auto" className="truncate">
            {file.name}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t('remove', { name: file.name })}
            onClick={() => {
              onChange(undefined);
            }}
          >
            <X aria-hidden="true" />
          </Button>
        </p>
      )}
      <p id={`${id}-hint`} className="text-body-sm text-muted-foreground">
        {t('hint', { size })}
      </p>
      {message !== undefined && (
        <p role="alert" className="text-body-sm text-destructive">
          {message}
        </p>
      )}
    </div>
  );
}
