'use client';

import { ImagePlus, LoaderCircle } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ChangeEvent, useId, useState } from 'react';
import { useProblemMessage } from '@/components/forms/form-messages';
import type { UploadRequest } from '@/lib/catalog/actions';
import { IMAGE_TYPES, MAX_IMAGE_BYTES } from '@/lib/catalog/forms';
import { type FormStatus, IDLE } from '@/lib/forms';
import { useRouter } from '@/i18n/navigation';

interface ImageUploaderProps {
  /** Asks the API for a signed upload policy; bound to the page's locale. */
  request: (contentType: string, sizeBytes: number) => Promise<UploadRequest>;
  /** Attaches the uploaded key to the product; bound to the product. */
  attach: (state: FormStatus, formData: FormData) => Promise<FormStatus>;
  /** No more images fit. */
  disabled?: boolean | undefined;
}

type Phase = 'idle' | 'uploading' | 'attaching';

/**
 * Picks an image and sends it straight to the bucket with the policy the API signs, then tells
 * the API to attach it. The file never passes through the web server or the API.
 */
export function ImageUploader({ request, attach, disabled = false }: ImageUploaderProps) {
  const t = useTranslations('admin.catalog.products.images');
  const problemMessage = useProblemMessage();
  const router = useRouter();
  const id = useId();
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState<string | undefined>(undefined);
  const busy = phase !== 'idle';

  const upload = async (file: File) => {
    if (!(IMAGE_TYPES as readonly string[]).includes(file.type)) {
      setError(t('wrongType'));
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError(t('tooLarge', { size: String(MAX_IMAGE_BYTES / 1_048_576) }));
      return;
    }
    setError(undefined);
    setPhase('uploading');
    try {
      const requested = await request(file.type, file.size);
      if (!requested.ok) {
        setError(problemMessage(requested.problem));
        return;
      }
      const { policy } = requested;
      const body = new FormData();
      for (const [name, value] of Object.entries(policy.fields)) body.append(name, value);
      body.append('file', file);
      let response: Response;
      try {
        response = await fetch(policy.url, { method: 'POST', body });
      } catch {
        setError(t('uploadFailed'));
        return;
      }
      if (!response.ok) {
        setError(t('uploadFailed'));
        return;
      }
      setPhase('attaching');
      const attachment = new FormData();
      attachment.set('uploadKey', policy.key);
      const status = await attach(IDLE, attachment);
      if (status.status === 'error') {
        setError(problemMessage(status.problem));
        return;
      }
      router.refresh();
    } finally {
      setPhase('idle');
    }
  };

  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file !== undefined) void upload(file);
  };

  return (
    <div className="space-y-2">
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
        {phase === 'uploading'
          ? t('uploading')
          : phase === 'attaching'
            ? t('attaching')
            : t('upload')}
        <input
          id={id}
          type="file"
          accept={IMAGE_TYPES.join(',')}
          className="sr-only"
          disabled={disabled || busy}
          aria-busy={busy}
          onChange={onChange}
        />
      </label>
      {error !== undefined && (
        <p role="alert" className="text-caption text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
