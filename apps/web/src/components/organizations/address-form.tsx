'use client';

import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { FormError } from '@/components/forms/form-messages';
import { SubmitButton } from '@/components/forms/submit-button';
import { TextField } from '@/components/forms/text-field';
import { NativeSelect } from '@/components/ui/native-select';
import { type FormStatus, IDLE } from '@/lib/forms';
import type { AddressValues } from '@/lib/organizations/forms';

interface AddressFormProps {
  action: (
    state: FormStatus<AddressValues>,
    formData: FormData,
  ) => Promise<FormStatus<AddressValues>>;
  regions: readonly { code: string; name: string }[];
  address?: (AddressValues & { isDefault: boolean }) | undefined;
  /** The first address is the default whatever the box says, so it is not offered then. */
  canChooseDefault: boolean;
}

export function AddressForm({ action, regions, address, canChooseDefault }: AddressFormProps) {
  const t = useTranslations('organizations.addresses');
  const [state, formAction] = useActionState(action, IDLE);
  const values: Partial<AddressValues> =
    state.status === 'error' ? { ...address, ...state.values } : (address ?? {});
  const fields = state.status === 'error' ? state.fields : {};

  return (
    <form action={formAction} className="space-y-4">
      <FormError state={state} />
      <TextField
        name="label"
        label={t('fields.label')}
        description={t('fields.labelHint')}
        error={fields.label}
        defaultValue={values.label}
        maxLength={60}
      />
      <TextField
        name="contactName"
        label={t('fields.contactName')}
        error={fields.contactName}
        defaultValue={values.contactName}
        autoComplete="name"
        maxLength={120}
        required
      />
      <TextField
        name="phone"
        label={t('fields.phone')}
        error={fields.phone}
        defaultValue={values.phone}
        autoComplete="tel"
        inputMode="tel"
        dir="ltr"
        maxLength={20}
        required
      />
      <div className="flex flex-col gap-1.5">
        <label htmlFor="regionCode" className="text-label">
          {t('fields.region')}
        </label>
        <NativeSelect
          id="regionCode"
          name="regionCode"
          defaultValue={values.regionCode ?? ''}
          aria-invalid={fields.regionCode !== undefined || undefined}
          required
        >
          <option value="" disabled>
            {t('fields.regionPlaceholder')}
          </option>
          {regions.map((region) => (
            <option key={region.code} value={region.code}>
              {region.name}
            </option>
          ))}
        </NativeSelect>
        {fields.regionCode !== undefined && (
          <p className="text-caption text-destructive">{fields.regionCode}</p>
        )}
      </div>
      <TextField
        name="city"
        label={t('fields.city')}
        error={fields.city}
        defaultValue={values.city}
        autoComplete="address-level2"
        maxLength={80}
        required
      />
      <TextField
        name="addressLine"
        label={t('fields.addressLine')}
        error={fields.addressLine}
        defaultValue={values.addressLine}
        autoComplete="street-address"
        maxLength={240}
        required
      />
      {canChooseDefault && (
        <label className="flex items-center gap-3 text-body-sm">
          <input
            type="checkbox"
            name="isDefault"
            defaultChecked={address?.isDefault === true}
            className="size-5 accent-primary"
          />
          <span>{t('fields.isDefault')}</span>
        </label>
      )}
      <SubmitButton>{t('submit')}</SubmitButton>
    </form>
  );
}
