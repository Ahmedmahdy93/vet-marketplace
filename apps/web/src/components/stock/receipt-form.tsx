'use client';

import { PackagePlus } from 'lucide-react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { FormError, FormSuccess } from '@/components/forms/form-messages';
import { SelectField } from '@/components/forms/select-field';
import { SubmitButton } from '@/components/forms/submit-button';
import { TextField } from '@/components/forms/text-field';
import { type FormStatus, IDLE } from '@/lib/forms';
import { price } from '@/lib/money';
import { MAX_RECEIPT_QUANTITY, MAX_REFERENCE_LENGTH, type ReceiptValues } from '@/lib/stock/forms';

export interface OfferChoice {
  readonly id: string;
  /** The product's name in the page's language. */
  readonly name: string;
  /** What is on the shelf now. */
  readonly onHand: number;
}

interface ReceiptFormProps {
  offers: readonly OfferChoice[];
  /** The offer picked beforehand, such as from its own page. */
  offerId?: string | undefined;
  today: string;
  action: (
    state: FormStatus<ReceiptValues>,
    formData: FormData,
  ) => Promise<FormStatus<ReceiptValues>>;
}

/**
 * Records packs that came into the platform's store: the offer, how many, what each cost, the
 * supplier's reference and the day. The API raises the count and folds the cost into the
 * weighted average; the form then shows both as they stand.
 */
export function ReceiptForm({ offers, offerId, today, action }: ReceiptFormProps) {
  const t = useTranslations('admin.stock.form');
  const format = useFormatter();
  const locale = useLocale();
  const [state, formAction] = useActionState(action, IDLE);
  const values = state.status === 'error' ? state.values : {};
  const fields = state.status === 'error' ? state.fields : {};
  const after = state.status === 'success' ? state.values : undefined;

  return (
    <form action={formAction} className="space-y-4">
      <FormError state={state} />
      {after !== undefined && (
        <FormSuccess>
          {after.averageCostAfter === undefined || after.averageCostAfter === ''
            ? t('savedNoCost', { n: format.number(Number(after.onHandAfter ?? 0), 'integer') })
            : t('saved', {
                n: format.number(Number(after.onHandAfter ?? 0), 'integer'),
                cost: price(after.averageCostAfter, locale === 'en' ? 'en' : 'ar'),
              })}
        </FormSuccess>
      )}
      <SelectField
        name="offerId"
        label={t('offer')}
        description={t('offerHint')}
        error={fields.offerId}
        defaultValue={values.offerId ?? after?.offerId ?? offerId ?? ''}
        required
      >
        <option value="">{t('chooseOffer')}</option>
        {offers.map((offer) => (
          <option key={offer.id} value={offer.id}>
            {t('offerOption', { name: offer.name, n: format.number(offer.onHand, 'integer') })}
          </option>
        ))}
      </SelectField>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          name="quantity"
          label={t('quantity')}
          error={fields.quantity}
          defaultValue={values.quantity ?? ''}
          type="number"
          inputMode="numeric"
          dir="ltr"
          min={1}
          max={MAX_RECEIPT_QUANTITY}
          step={1}
          required
        />
        <TextField
          name="unitCost"
          label={t('unitCost')}
          description={t('unitCostHint')}
          error={fields.unitCost}
          defaultValue={values.unitCost ?? ''}
          inputMode="decimal"
          dir="ltr"
          placeholder="0.00"
          required
        />
        <TextField
          name="reference"
          label={t('reference')}
          description={t('referenceHint')}
          error={fields.reference}
          defaultValue={values.reference ?? ''}
          dir="auto"
          maxLength={MAX_REFERENCE_LENGTH}
          autoComplete="off"
        />
        <TextField
          name="receivedOn"
          label={t('receivedOn')}
          error={fields.receivedOn}
          defaultValue={values.receivedOn ?? today}
          type="date"
          dir="ltr"
          max={today}
        />
      </div>
      <SubmitButton>
        <PackagePlus aria-hidden="true" />
        {t('submit')}
      </SubmitButton>
    </form>
  );
}
