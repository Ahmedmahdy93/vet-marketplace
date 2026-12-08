'use client';

import { useTranslations } from 'next-intl';
import { useActionState, useState } from 'react';
import { FormError, FormSuccess } from '@/components/forms/form-messages';
import { SubmitButton } from '@/components/forms/submit-button';
import { TextField } from '@/components/forms/text-field';
import { NativeSelect } from '@/components/ui/native-select';
import { type FormStatus, IDLE } from '@/lib/forms';
import { BUYER_TYPES, isBuyerType, type OrganizationValues } from '@/lib/organizations/forms';

type OrganizationAction = (
  state: FormStatus<OrganizationValues>,
  formData: FormData,
) => Promise<FormStatus<OrganizationValues>>;

type OrganizationFormProps =
  | { mode: 'create'; action: OrganizationAction }
  | {
      mode: 'edit';
      action: OrganizationAction;
      organization: OrganizationValues & { version: number };
    };

/** Creates an organization, or edits the name and tax number of one (the type never changes). */
export function OrganizationForm(props: OrganizationFormProps) {
  const t = useTranslations('organizations');
  const [state, formAction] = useActionState(props.action, IDLE);
  const initial: Partial<OrganizationValues> = props.mode === 'edit' ? props.organization : {};
  const values = state.status === 'error' ? { ...initial, ...state.values } : initial;
  const fields = state.status === 'error' ? state.fields : {};
  const [buyerType, setBuyerType] = useState(
    isBuyerType(values.buyerType) ? values.buyerType : 'clinic',
  );

  return (
    <form action={formAction} className="space-y-4">
      <FormError state={state} />
      {state.status === 'success' && <FormSuccess>{t('overview.saved')}</FormSuccess>}
      {props.mode === 'edit' && (
        <input type="hidden" name="version" value={props.organization.version} />
      )}
      <TextField
        name="name"
        label={t('fields.name')}
        description={t('fields.nameHint')}
        error={fields.name}
        defaultValue={values.name}
        autoComplete="organization"
        maxLength={160}
        required
      />
      {props.mode === 'create' ? (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="buyerType" className="text-label">
            {t('fields.buyerType')}
          </label>
          <NativeSelect
            id="buyerType"
            name="buyerType"
            value={buyerType}
            onChange={(event) => {
              setBuyerType(isBuyerType(event.target.value) ? event.target.value : 'clinic');
            }}
          >
            {BUYER_TYPES.map((type) => (
              <option key={type} value={type}>
                {t(`buyerTypes.${type}`)}
              </option>
            ))}
          </NativeSelect>
          {fields.buyerType !== undefined && (
            <p className="text-caption text-destructive">{fields.buyerType}</p>
          )}
        </div>
      ) : null}
      {buyerType !== 'consumer' && (
        <TextField
          name="taxNumber"
          label={t('fields.taxNumber')}
          description={t('fields.taxNumberHint')}
          error={fields.taxNumber}
          defaultValue={values.taxNumber}
          inputMode="numeric"
          dir="ltr"
          maxLength={11}
        />
      )}
      <SubmitButton>
        {props.mode === 'create' ? t('new.submit') : t('overview.submit')}
      </SubmitButton>
    </form>
  );
}
