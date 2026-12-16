'use client';

import { ImagePlus, LoaderCircle, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ChangeEvent, useActionState, useId, useState } from 'react';
import { CategoryOptions } from '@/components/catalog/product-filter-form';
import { FormError, useProblemMessage } from '@/components/forms/form-messages';
import { SelectField } from '@/components/forms/select-field';
import { SubmitButton } from '@/components/forms/submit-button';
import { TextField } from '@/components/forms/text-field';
import { TextareaField } from '@/components/forms/textarea-field';
import { Button } from '@/components/ui/button';
import { IMAGE_TYPES, MAX_IMAGE_BYTES } from '@/lib/catalog/forms';
import { type FormStatus, IDLE } from '@/lib/forms';
import {
  type CategoryChoice,
  MAX_BRAND_TEXT_LENGTH,
  MAX_PACK_TEXT_LENGTH,
  MAX_REQUEST_DETAILS_LENGTH,
  MAX_REQUEST_NAME_LENGTH,
  MAX_REQUEST_PHOTOS,
  type RequestValues,
} from '@/lib/seller/forms';
import type { UploadRequest } from '@/lib/uploads/request';

interface ProductRequestFormProps {
  categories: readonly CategoryChoice[];
  /** Asks the API for a signed upload policy for one photo; bound to the page's locale. */
  requestUpload: (contentType: string, sizeBytes: number) => Promise<UploadRequest>;
  action: (
    state: FormStatus<RequestValues>,
    formData: FormData,
  ) => Promise<FormStatus<RequestValues>>;
}

const EMPTY: RequestValues = {
  productName: '',
  brandText: '',
  barcode: '',
  packText: '',
  categoryId: '',
  details: '',
};

/**
 * A product the catalog lacks, in the seller's own words, with photos of the pack. The photos go
 * straight to the bucket as they are picked and travel as keys in the form, so a failed submit
 * keeps them; the API checks the keys and the text.
 */
export function ProductRequestForm({ categories, requestUpload, action }: ProductRequestFormProps) {
  const t = useTranslations('seller.requests.form');
  const [state, formAction] = useActionState(action, IDLE);
  const values: RequestValues = state.status === 'error' ? { ...EMPTY, ...state.values } : EMPTY;
  const fields = state.status === 'error' ? state.fields : {};
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [uploading, setUploading] = useState(false);

  return (
    <form action={formAction} className="space-y-6">
      <FormError state={state} />
      <TextField
        name="productName"
        label={t('productName')}
        description={t('productNameHint')}
        error={fields.productName}
        defaultValue={values.productName}
        dir="auto"
        maxLength={MAX_REQUEST_NAME_LENGTH}
        autoComplete="off"
        required
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          name="brandText"
          label={t('brandText')}
          error={fields.brandText}
          defaultValue={values.brandText}
          dir="auto"
          maxLength={MAX_BRAND_TEXT_LENGTH}
          autoComplete="off"
        />
        <TextField
          name="barcode"
          label={t('barcode')}
          description={t('barcodeHint')}
          error={fields.barcode}
          defaultValue={values.barcode}
          dir="ltr"
          inputMode="numeric"
          pattern="[0-9]{8,14}"
          autoComplete="off"
        />
        <TextField
          name="packText"
          label={t('packText')}
          description={t('packTextHint')}
          error={fields.packText}
          defaultValue={values.packText}
          dir="auto"
          maxLength={MAX_PACK_TEXT_LENGTH}
          autoComplete="off"
        />
        <SelectField
          name="categoryId"
          label={t('category')}
          description={t('categoryHint')}
          error={fields.categoryId}
          defaultValue={values.categoryId}
        >
          <option value="">{t('anyCategory')}</option>
          <CategoryOptions categories={categories} />
        </SelectField>
      </div>
      <TextareaField
        name="details"
        label={t('details')}
        description={t('detailsHint')}
        error={fields.details}
        defaultValue={values.details}
        dir="auto"
        rows={4}
        maxLength={MAX_REQUEST_DETAILS_LENGTH}
      />
      <PhotoPicker
        photos={photos}
        onChange={setPhotos}
        onBusy={setUploading}
        requestUpload={requestUpload}
        error={fields.imageKeys}
      />
      <SubmitButton disabled={uploading}>{t('submit')}</SubmitButton>
    </form>
  );
}

interface Photo {
  /** The upload's key in the bucket, sent with the form. */
  readonly key: string;
  /** A local preview of the picked file. */
  readonly preview: string;
  readonly name: string;
}

interface PhotoPickerProps {
  photos: readonly Photo[];
  onChange: (photos: Photo[]) => void;
  onBusy: (busy: boolean) => void;
  requestUpload: (contentType: string, sizeBytes: number) => Promise<UploadRequest>;
  error?: string | undefined;
}

/** Picks up to three photos and sends each straight to the bucket with the policy the API signs. */
function PhotoPicker({ photos, onChange, onBusy, requestUpload, error }: PhotoPickerProps) {
  const t = useTranslations('seller.requests.form');
  const problemMessage = useProblemMessage();
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | undefined>(undefined);
  const full = photos.length >= MAX_REQUEST_PHOTOS;

  const upload = async (file: File): Promise<Photo | string> => {
    if (!(IMAGE_TYPES as readonly string[]).includes(file.type)) return t('wrongType');
    if (file.size > MAX_IMAGE_BYTES) {
      return t('tooLarge', { size: String(MAX_IMAGE_BYTES / 1_048_576) });
    }
    const requested = await requestUpload(file.type, file.size);
    if (!requested.ok) return problemMessage(requested.problem);
    const { policy } = requested;
    const body = new FormData();
    for (const [name, value] of Object.entries(policy.fields)) body.append(name, value);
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
        if (next.length >= MAX_REQUEST_PHOTOS) {
          setFailure(t('tooMany', { max: String(MAX_REQUEST_PHOTOS) }));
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

  return (
    <div className="space-y-3">
      <div>
        <p className="text-label">{t('photos')}</p>
        <p className="text-caption text-muted-foreground">
          {t('photosHint', {
            max: String(MAX_REQUEST_PHOTOS),
            size: String(MAX_IMAGE_BYTES / 1_048_576),
          })}
        </p>
      </div>
      {photos.length > 0 && (
        <ul className="flex flex-wrap gap-3">
          {photos.map((photo) => (
            <li key={photo.key} className="relative">
              <input type="hidden" name="imageKeys" value={photo.key} />
              {/* eslint-disable-next-line @next/next/no-img-element -- previews are object URLs of the chosen files */}
              <img
                src={photo.preview}
                alt={photo.name}
                className="size-24 rounded-md border object-cover"
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label={t('removePhoto')}
                className="absolute -top-2 -end-2 size-7 rounded-full"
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
        {busy ? t('uploading') : t('addPhoto')}
        <input
          id={id}
          type="file"
          accept={IMAGE_TYPES.join(',')}
          multiple
          className="sr-only"
          disabled={full || busy}
          aria-busy={busy}
          onChange={onPick}
        />
      </label>
      {(failure ?? error) !== undefined && (
        <p role="alert" className="text-caption text-destructive">
          {failure ?? error}
        </p>
      )}
    </div>
  );
}
