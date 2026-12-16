'use client';

import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { FormError, FormSuccess } from '@/components/forms/form-messages';
import { SelectField } from '@/components/forms/select-field';
import { SubmitButton } from '@/components/forms/submit-button';
import { TextField } from '@/components/forms/text-field';
import { TextareaField } from '@/components/forms/textarea-field';
import { type FormStatus, IDLE } from '@/lib/forms';
import {
  MAX_ABOUT_LENGTH,
  MAX_ADDRESS_LENGTH,
  MAX_CITY_LENGTH,
  MAX_LEGAL_NAME_LENGTH,
  MAX_REGISTER_NUMBER_LENGTH,
  MAX_SELLER_NAME_LENGTH,
  type SellerValues,
} from '@/lib/sellers/forms';

export interface SellerFormProps {
  regions: readonly { readonly code: string; readonly name: string }[];
  /** Absent for a new seller. */
  seller?: (SellerValues & { readonly version: number }) | undefined;
  action: (
    state: FormStatus<SellerValues>,
    formData: FormData,
  ) => Promise<FormStatus<SellerValues>>;
  /** Operations staff see the values; only administrators change them. */
  readOnly?: boolean | undefined;
  /** Staff create and edit any seller; an owner applies with the same fields and edits their own. */
  audience?: 'staff' | 'owner' | undefined;
}

const EMPTY: SellerValues = {
  name: '',
  legalName: '',
  commercialRegisterNumber: '',
  taxNumber: '',
  vatRegisteredFrom: '',
  regionCode: '',
  city: '',
  addressLine: '',
  about: '',
  minOrderValue: '',
};

/**
 * A seller's profile: the store name buyers see, the registration the agreement and the invoices
 * need, where it is, and the minimum order. The API validates the tax number, the governorate and
 * the amount, so each error lands under its own field.
 */
export function SellerForm({
  regions,
  seller,
  action,
  readOnly = false,
  audience = 'staff',
}: SellerFormProps) {
  const t = useTranslations('admin.sellers.form');
  const submitKey = seller !== undefined ? 'save' : audience === 'owner' ? 'apply' : 'create';
  const [state, formAction] = useActionState(action, IDLE);
  const saved = seller ?? EMPTY;
  const values: SellerValues = state.status === 'error' ? { ...saved, ...state.values } : saved;
  const fields = state.status === 'error' ? state.fields : {};

  return (
    <form action={formAction} className="space-y-6">
      <FormError state={state} />
      {state.status === 'success' && (
        <FormSuccess>{t(audience === 'owner' ? 'savedOwn' : 'saved')}</FormSuccess>
      )}
      <fieldset disabled={readOnly} className="space-y-6">
        {seller !== undefined && <input type="hidden" name="version" value={seller.version} />}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            name="name"
            label={t('name')}
            description={t('nameHint')}
            error={fields.name}
            defaultValue={values.name}
            maxLength={MAX_SELLER_NAME_LENGTH}
            required
          />
          <TextField
            name="legalName"
            label={t('legalName')}
            error={fields.legalName}
            defaultValue={values.legalName}
            maxLength={MAX_LEGAL_NAME_LENGTH}
            required
          />
          <TextField
            name="commercialRegisterNumber"
            label={t('commercialRegisterNumber')}
            error={fields.commercialRegisterNumber}
            defaultValue={values.commercialRegisterNumber}
            dir="ltr"
            maxLength={MAX_REGISTER_NUMBER_LENGTH}
            autoComplete="off"
            required
          />
          <TextField
            name="taxNumber"
            label={t('taxNumber')}
            description={t('taxNumberHint')}
            error={fields.taxNumber}
            defaultValue={values.taxNumber}
            dir="ltr"
            inputMode="numeric"
            pattern="[0-9\-]{9,11}"
            maxLength={11}
            autoComplete="off"
            required
          />
          <TextField
            name="vatRegisteredFrom"
            label={t('vatRegisteredFrom')}
            description={t('vatRegisteredFromHint')}
            error={fields.vatRegisteredFrom}
            defaultValue={values.vatRegisteredFrom}
            type="date"
            dir="ltr"
          />
          <TextField
            name="minOrderValue"
            label={t('minOrderValue')}
            description={t('minOrderValueHint')}
            error={fields.minOrderValue}
            defaultValue={values.minOrderValue}
            dir="ltr"
            inputMode="decimal"
            pattern="\d{1,13}(\.\d{1,2})?"
            autoComplete="off"
          />
          <SelectField
            name="regionCode"
            label={t('region')}
            error={fields.regionCode}
            defaultValue={values.regionCode}
            required
          >
            <option value="" disabled>
              {t('regionPlaceholder')}
            </option>
            {regions.map((region) => (
              <option key={region.code} value={region.code}>
                {region.name}
              </option>
            ))}
          </SelectField>
          <TextField
            name="city"
            label={t('city')}
            error={fields.city}
            defaultValue={values.city}
            maxLength={MAX_CITY_LENGTH}
            required
          />
          <TextField
            name="addressLine"
            label={t('addressLine')}
            error={fields.addressLine}
            defaultValue={values.addressLine}
            maxLength={MAX_ADDRESS_LENGTH}
            className="sm:col-span-2"
            required
          />
          <TextareaField
            name="about"
            label={t('about')}
            description={t('aboutHint')}
            error={fields.about}
            defaultValue={values.about}
            dir="auto"
            rows={4}
            maxLength={MAX_ABOUT_LENGTH}
            className="flex flex-col gap-1.5 sm:col-span-2"
          />
        </div>
        {seller === undefined && audience === 'staff' && (
          <label className="grid grid-cols-[auto_1fr] items-start gap-x-3 rounded-md border p-3 has-checked:border-primary has-checked:bg-primary/5">
            <input type="checkbox" name="isPlatform" className="mt-0.5 size-5 accent-primary" />
            <span className="text-body">{t('isPlatform')}</span>
            <span className="col-start-2 text-caption text-muted-foreground">
              {t('isPlatformHint')}
            </span>
          </label>
        )}
        {!readOnly && <SubmitButton>{t(submitKey)}</SubmitButton>}
      </fieldset>
    </form>
  );
}
