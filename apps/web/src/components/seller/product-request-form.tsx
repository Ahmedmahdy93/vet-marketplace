'use client';

import { useTranslations } from 'next-intl';
import { useActionState, useState } from 'react';
import { CategoryOptions } from '@/components/catalog/product-filter-form';
import { FormError } from '@/components/forms/form-messages';
import { type PickedPhoto, PhotoPicker } from '@/components/forms/photo-picker';
import { SelectField } from '@/components/forms/select-field';
import { SubmitButton } from '@/components/forms/submit-button';
import { TextField } from '@/components/forms/text-field';
import { TextareaField } from '@/components/forms/textarea-field';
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
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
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
        name="imageKeys"
        label={t('photos')}
        max={MAX_REQUEST_PHOTOS}
        maxBytes={MAX_IMAGE_BYTES}
        types={IMAGE_TYPES}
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
