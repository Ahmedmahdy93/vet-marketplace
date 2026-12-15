'use client';

import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { FormError, FormSuccess } from '@/components/forms/form-messages';
import { SubmitButton } from '@/components/forms/submit-button';
import { TextField } from '@/components/forms/text-field';
import type { SettingsValues } from '@/lib/admin/forms';
import { type FormStatus, IDLE } from '@/lib/forms';

interface SettingsFormProps {
  action: (
    state: FormStatus<SettingsValues>,
    formData: FormData,
  ) => Promise<FormStatus<SettingsValues>>;
  settings: SettingsValues & { version: number };
}

/** Admins only. Carries the `version` the page read, so two admins never overwrite each other. */
export function SettingsForm({ action, settings }: SettingsFormProps) {
  const t = useTranslations('admin.settings');
  const [state, formAction] = useActionState(action, IDLE);
  const values = state.status === 'error' ? { ...settings, ...state.values } : settings;
  const fields = state.status === 'error' ? state.fields : {};

  return (
    <form action={formAction} className="space-y-4">
      <FormError state={state} />
      {state.status === 'success' && <FormSuccess>{t('saved')}</FormSuccess>}
      <input type="hidden" name="version" value={settings.version} />
      <TextField
        name="defaultCommissionPercent"
        label={t('fields.defaultCommissionPercent')}
        description={t('hints.defaultCommissionPercent')}
        error={fields.defaultCommissionPercent}
        defaultValue={values.defaultCommissionPercent}
        inputMode="decimal"
        dir="ltr"
        pattern="100(\.00?)?|\d{1,2}(\.\d{1,2})?"
        required
      />
      <TextField
        name="promoMonths"
        label={t('fields.promoMonths')}
        description={t('hints.promoMonths')}
        error={fields.promoMonths}
        defaultValue={values.promoMonths}
        type="number"
        inputMode="numeric"
        dir="ltr"
        min={0}
        max={120}
        step={1}
        required
      />
      <TextField
        name="claimWindowDays"
        label={t('fields.claimWindowDays')}
        description={t('hints.claimWindowDays')}
        error={fields.claimWindowDays}
        defaultValue={values.claimWindowDays}
        type="number"
        inputMode="numeric"
        dir="ltr"
        min={1}
        max={365}
        step={1}
        required
      />
      <TextField
        name="settlementGraceDays"
        label={t('fields.settlementGraceDays')}
        description={t('hints.settlementGraceDays')}
        error={fields.settlementGraceDays}
        defaultValue={values.settlementGraceDays}
        type="number"
        inputMode="numeric"
        dir="ltr"
        min={0}
        max={365}
        step={1}
        required
      />
      <TextField
        name="orderAcceptHours"
        label={t('fields.orderAcceptHours')}
        description={t('hints.orderAcceptHours')}
        error={fields.orderAcceptHours}
        defaultValue={values.orderAcceptHours}
        type="number"
        inputMode="numeric"
        dir="ltr"
        min={1}
        max={168}
        step={1}
        required
      />
      <TextField
        name="settlementDueDays"
        label={t('fields.settlementDueDays')}
        description={t('hints.settlementDueDays')}
        error={fields.settlementDueDays}
        defaultValue={values.settlementDueDays}
        type="number"
        inputMode="numeric"
        dir="ltr"
        min={1}
        max={60}
        step={1}
        required
      />
      <SubmitButton>{t('submit')}</SubmitButton>
    </form>
  );
}
