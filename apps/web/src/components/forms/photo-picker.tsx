'use client';

import { ImagePlus, LoaderCircle, X } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { type ChangeEvent, useId, useState } from 'react';
import { useProblemMessage } from '@/components/forms/form-messages';
import { Button } from '@/components/ui/button';
import type { UploadRequest } from '@/lib/uploads/request';

export interface PickedPhoto {
  /** The upload's key in the bucket, sent with the form. */
  readonly key: string;
  /** A local preview of the picked file. */
  readonly preview: string;
  readonly name: string;
}

interface PhotoPickerProps {
  /** The form field each key travels in, once per photo. */
  name: string;
  label: string;
  max: number;
  maxBytes: number;
  types: readonly string[];
  photos: readonly PickedPhoto[];
  onChange: (photos: PickedPhoto[]) => void;
  onBusy: (busy: boolean) => void;
  /** Asks the API for a signed upload policy for one file; bound to the page's locale. */
  requestUpload: (contentType: string, sizeBytes: number) => Promise<UploadRequest>;
  error?: string | undefined;
}

const MEBIBYTE = 1_048_576;

/**
 * Picks photos and sends each straight to the bucket with the policy the API signs, so no file
 * passes through the web server. The keys travel as hidden fields, so a failed submit keeps them;
 * the API checks every key when the form arrives.
 */
export function PhotoPicker({
  name,
  label,
  max,
  maxBytes,
  types,
  photos,
  onChange,
  onBusy,
  requestUpload,
  error,
}: PhotoPickerProps) {
  const t = useTranslations('photoPicker');
  const format = useFormatter();
  const problemMessage = useProblemMessage();
  const id = useId();
  const hintId = `${id}-hint`;
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | undefined>(undefined);
  const full = photos.length >= max;
  const size = String(maxBytes / MEBIBYTE);
  const most = { max, n: format.number(max, 'integer') };

  const upload = async (file: File): Promise<PickedPhoto | string> => {
    if (!types.includes(file.type)) return t('wrongType');
    if (file.size > maxBytes) return t('tooLarge', { size });
    let requested: UploadRequest;
    try {
      requested = await requestUpload(file.type, file.size);
    } catch {
      // The Server Action itself failed (the connection dropped, a new release): no slot.
      return t('uploadFailed');
    }
    if (!requested.ok) return problemMessage(requested.problem);
    const { policy } = requested;
    const body = new FormData();
    for (const [field, value] of Object.entries(policy.fields)) body.append(field, value);
    body.append('file', file);
    let response: Response;
    try {
      response = await fetch(policy.url, { method: 'POST', body });
    } catch {
      return t('uploadFailed');
    }
    if (!response.ok) return t('uploadFailed');
    return { key: policy.key, preview: URL.createObjectURL(file), name: file.name };
  };

  const addAll = async (files: File[]) => {
    setFailure(undefined);
    setBusy(true);
    onBusy(true);
    try {
      let next = [...photos];
      for (const file of files) {
        if (next.length >= max) {
          setFailure(t('tooMany', most));
          break;
        }
        const result = await upload(file);
        if (typeof result === 'string') {
          setFailure(result);
          break;
        }
        next = [...next, result];
        onChange(next);
      }
    } finally {
      setBusy(false);
      onBusy(false);
    }
  };

  const onPick = (event: ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])];
    event.target.value = '';
    if (files.length > 0) void addAll(files);
  };

  const remove = (key: string) => {
    const photo = photos.find((candidate) => candidate.key === key);
    if (photo !== undefined) URL.revokeObjectURL(photo.preview);
    onChange(photos.filter((candidate) => candidate.key !== key));
  };

  const message = failure ?? error;
  return (
    <div className="space-y-3">
      <div>
        <p className="text-label">{label}</p>
        <p id={hintId} className="text-caption text-muted-foreground">
          {t('hint', { ...most, size })}
        </p>
      </div>
      {photos.length > 0 && (
        <ul className="flex flex-wrap gap-3">
          {photos.map((photo) => (
            <li key={photo.key} className="relative">
              <input type="hidden" name={name} value={photo.key} />
              {/* eslint-disable-next-line @next/next/no-img-element -- previews are object URLs of the chosen files */}
              <img
                src={photo.preview}
                alt={photo.name}
                className="size-24 rounded-md border object-cover"
              />
              {/* Not while an upload runs: its list was read when it began, so a photo removed
                  meanwhile would come back with the next one that lands. */}
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label={t('remove')}
                className="absolute -top-2 -end-2 size-7 rounded-full"
                disabled={busy}
                onClick={() => {
                  remove(photo.key);
                }}
              >
                <X aria-hidden="true" className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <label
        htmlFor={id}
        className={
          'inline-flex h-11 cursor-pointer items-center gap-2 rounded-md border border-input bg-background px-5 text-button hover:bg-accent ' +
          'has-disabled:cursor-not-allowed has-disabled:opacity-50'
        }
      >
        {busy ? (
          <LoaderCircle aria-hidden="true" className="size-5 animate-spin" />
        ) : (
          <ImagePlus aria-hidden="true" className="size-5" />
        )}
        {busy ? t('uploading') : t('add')}
        <input
          id={id}
          type="file"
          accept={types.join(',')}
          multiple
          className="sr-only"
          disabled={full || busy}
          aria-busy={busy}
          aria-describedby={hintId}
          onChange={onPick}
        />
      </label>
      {message !== undefined && (
        <p role="alert" className="text-caption text-destructive">
          {message}
        </p>
      )}
    </div>
  );
}
