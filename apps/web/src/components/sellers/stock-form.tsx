'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { FormError, FormSuccess } from '@/components/forms/form-messages';
import { SubmitButton } from '@/components/forms/submit-button';
import { TextField } from '@/components/forms/text-field';
import { type FormStatus, IDLE } from '@/lib/forms';
import { MAX_QUANTITY, type StockValues } from '@/lib/sellers/forms';

interface StockFormProps {
  onHand: number;
  action: (state: FormStatus<StockValues>, formData: FormData) => Promise<FormStatus<StockValues>>;
}

/**
 * Sets the packs on the shelf. The form carries the count it was rendered with, and the API
 * writes only while that count still holds, so two people counting at once cannot overwrite
 * each other: the second one sees the new count and counts again.
 */
export function StockForm({ onHand, action }: StockFormProps) {
  const t = useTranslations('admin.offers.stock');
  const format = useFormatter();
  const [state, formAction] = useActionState(action, IDLE);
  const values = state.status === 'error' ? state.values : {};
  const fields = state.status === 'error' ? state.fields : {};

  return (
    <form action={formAction} className="space-y-4">
      <FormError state={state} />
      {state.status === 'success' && <FormSuccess>{t('saved')}</FormSuccess>}
      <input type="hidden" name="seen" value={onHand} />
      <div className="flex flex-wrap items-end gap-3">
        <TextField
          name="onHand"
          label={t('onHand')}
          description={t('seen', { n: format.number(onHand, 'integer') })}
          error={fields.onHand}
          defaultValue={values.onHand ?? String(onHand)}
          type="number"
          inputMode="numeric"
          dir="ltr"
          min={0}
          max={MAX_QUANTITY}
          step={1}
          className="w-40"
          required
        />
        <SubmitButton variant="outline">{t('submit')}</SubmitButton>
      </div>
    </form>
  );
}
