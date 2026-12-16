'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { useActionState, useState } from 'react';
import { FormError, FormSuccess } from '@/components/forms/form-messages';
import { type PickedPhoto, PhotoPicker } from '@/components/forms/photo-picker';
import { SubmitButton } from '@/components/forms/submit-button';
import { TextField } from '@/components/forms/text-field';
import { TextareaField } from '@/components/forms/textarea-field';
import {
  type AnswerValues,
  CLAIM_KINDS,
  CLAIM_PHOTO_TYPES,
  isResolution,
  MAX_ANSWER_NOTE_LENGTH,
  MAX_CLAIM_DESCRIPTION_LENGTH,
  MAX_CLAIM_PHOTO_BYTES,
  MAX_CLAIM_PHOTOS,
  type OpenClaimValues,
  RESOLUTIONS,
  type Resolution,
} from '@/lib/claims/forms';
import { type FormStatus, IDLE } from '@/lib/forms';
import { AMOUNT_PATTERN } from '@/lib/quotes/forms';
import type { UploadRequest } from '@/lib/uploads/request';

interface OpenClaimFormProps {
  /** The most packs a claim on the line may name now. */
  maxQuantity: number;
  /** Asks the API for a signed upload policy for one photo; bound to the page's locale. */
  requestUpload: (contentType: string, sizeBytes: number) => Promise<UploadRequest>;
  /** `openClaim` with the locale, the organization, the order and the line bound. */
  action: (
    state: FormStatus<OpenClaimValues>,
    formData: FormData,
  ) => Promise<FormStatus<OpenClaimValues>>;
}

/**
 * A claim on one line: defective or expired, how many packs, what is wrong in the buyer's words,
 * and photos of the packs, which go straight to the bucket as they are picked.
 */
export function OpenClaimForm({ maxQuantity, requestUpload, action }: OpenClaimFormProps) {
  const t = useTranslations('buyer.claims.form');
  const kinds = useTranslations('claims.kinds');
  const format = useFormatter();
  const [state, formAction] = useActionState(action, IDLE);
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [uploading, setUploading] = useState(false);
  const values = state.status === 'error' ? state.values : {};
  const fields = state.status === 'error' ? state.fields : {};
  const kind = values.kind ?? 'defective';
  return (
    <form action={formAction} className="space-y-6">
      <fieldset className="space-y-1">
        <legend className="text-label">{t('kind')}</legend>
        <div className="flex flex-wrap gap-x-6 gap-y-1">
          {CLAIM_KINDS.map((option) => (
            <label key={option} className="flex min-h-11 items-center gap-2 text-body">
              <input
                type="radio"
                name="kind"
                value={option}
                defaultChecked={option === kind}
                className="size-5 accent-primary"
              />
              <span>{kinds(option)}</span>
            </label>
          ))}
        </div>
        {fields.kind !== undefined && (
          <p role="alert" className="text-caption text-destructive">
            {fields.kind}
          </p>
        )}
      </fieldset>
      <TextField
        name="quantity"
        label={t('quantity')}
        description={t('quantityHint', {
          count: maxQuantity,
          n: format.number(maxQuantity, 'integer'),
        })}
        error={fields.quantity}
        defaultValue={values.quantity ?? String(maxQuantity)}
        type="number"
        inputMode="numeric"
        min={1}
        max={maxQuantity}
        step={1}
        required
        dir="ltr"
        className="max-w-48"
      />
      <TextareaField
        name="description"
        label={t('description')}
        description={t('descriptionHint')}
        error={fields.description}
        defaultValue={values.description ?? ''}
        dir="auto"
        rows={4}
        maxLength={MAX_CLAIM_DESCRIPTION_LENGTH}
        required
      />
      <PhotoPicker
        name="photos"
        label={t('photos')}
        max={MAX_CLAIM_PHOTOS}
        maxBytes={MAX_CLAIM_PHOTO_BYTES}
        types={CLAIM_PHOTO_TYPES}
        photos={photos}
        onChange={setPhotos}
        onBusy={setUploading}
        requestUpload={requestUpload}
        error={fields.photos}
      />
      <FormError state={state} />
      <SubmitButton size="lg" disabled={uploading || photos.length === 0}>
        {t('submit')}
      </SubmitButton>
    </form>
  );
}

interface ResolveClaimFormProps {
  /** The most a refund may be (packs × the price paid), written as a price. */
  ceiling: string;
  /** The answer sent before, when the store answers again while the claim is in progress. */
  current?: {
    readonly resolution: Resolution;
    readonly refundAmount: string;
    readonly note: string;
  };
  /** `resolveClaim` with the locale, the store, the claim and its version bound. */
  action: (
    state: FormStatus<AnswerValues>,
    formData: FormData,
  ) => Promise<FormStatus<AnswerValues>>;
}

/**
 * The store's answer: refund an amount, replace the packs, or refuse with the reason. The buyer
 * reads the note, may dispute the answer for a week, and staff decide a dispute.
 */
export function ResolveClaimForm({ ceiling, current, action }: ResolveClaimFormProps) {
  const t = useTranslations('seller.claims.answer');
  const resolutions = useTranslations('claims.resolutions');
  const [state, formAction] = useActionState(action, IDLE);
  const values = state.status === 'error' ? state.values : {};
  const fields = state.status === 'error' ? state.fields : {};
  const [resolution, setResolution] = useState<Resolution | undefined>(() => {
    const kept = values.resolution ?? current?.resolution;
    return isResolution(kept) ? kept : undefined;
  });
  if (state.status === 'success') return <FormSuccess>{t('sent')}</FormSuccess>;
  return (
    <form action={formAction} className="space-y-4">
      <fieldset className="space-y-1">
        <legend className="text-label">{t('resolution')}</legend>
        <div className="flex flex-wrap gap-x-6 gap-y-1">
          {RESOLUTIONS.map((option) => (
            <label key={option} className="flex min-h-11 items-center gap-2 text-body">
              <input
                type="radio"
                name="resolution"
                value={option}
                checked={resolution === option}
                onChange={() => {
                  setResolution(option);
                }}
                required
                className="size-5 accent-primary"
              />
              <span>{resolutions(option)}</span>
            </label>
          ))}
        </div>
        {fields.resolution !== undefined && (
          <p role="alert" className="text-caption text-destructive">
            {fields.resolution}
          </p>
        )}
      </fieldset>
      {resolution === 'refund' && (
        <TextField
          name="refundAmount"
          label={t('refundAmount')}
          description={t('refundAmountHint', { ceiling })}
          error={fields.refundAmount}
          defaultValue={values.refundAmount ?? current?.refundAmount ?? ''}
          inputMode="decimal"
          pattern={AMOUNT_PATTERN}
          required
          dir="ltr"
          autoComplete="off"
          className="max-w-64"
        />
      )}
      <TextareaField
        name="note"
        label={t('note')}
        description={resolution === 'rejected' ? t('noteRequired') : t('noteHint')}
        error={fields.note}
        defaultValue={values.note ?? current?.note ?? ''}
        dir="auto"
        rows={3}
        maxLength={MAX_ANSWER_NOTE_LENGTH}
        required={resolution === 'rejected'}
      />
      <FormError
        state={state}
        message={
          state.status === 'error' && state.messageKey === 'missing' ? t('missing') : undefined
        }
      />
      <SubmitButton disabled={resolution === undefined}>{t('submit')}</SubmitButton>
    </form>
  );
}
