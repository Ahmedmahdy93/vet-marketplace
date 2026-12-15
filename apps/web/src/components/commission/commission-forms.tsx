'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { type CategoryOption, CategoryOptions } from '@/components/catalog/product-filter-form';
import { FormError, FormSuccess } from '@/components/forms/form-messages';
import { SelectField } from '@/components/forms/select-field';
import { SubmitButton } from '@/components/forms/submit-button';
import { TextField } from '@/components/forms/text-field';
import { TextareaField } from '@/components/forms/textarea-field';
import {
  type AgreementValues,
  MONTH_PATTERN,
  PERCENT_PATTERN,
  type PromoValues,
  type RunValues,
} from '@/lib/commission/forms';
import { type FormStatus, IDLE } from '@/lib/forms';

type Action<V extends object> = (
  state: FormStatus<V>,
  formData: FormData,
) => Promise<FormStatus<V>>;

const fieldsOf = <V extends object>(state: FormStatus<V>) =>
  state.status === 'error' ? state.fields : {};
const valuesOf = <V extends object>(state: FormStatus<V>): Partial<V> =>
  state.status === 'error' ? state.values : {};

const MAX_REASON_LENGTH = 500;

interface AgreementFormProps {
  /** Live categories with their children, named in the page's language. */
  categories: readonly CategoryOption[];
  /** `setAgreement` with the locale and the seller bound. */
  action: Action<AgreementValues>;
}

/**
 * A new percent for one category (and the ones under it) or for all categories. The agreement
 * in effect for the same choice ends where the new one starts; orders already placed keep theirs.
 */
export function AgreementForm({ categories, action }: AgreementFormProps) {
  const t = useTranslations('admin.commission.agreementForm');
  const [state, formAction] = useActionState(action, IDLE);
  const fields = fieldsOf(state);
  const values = valuesOf(state);
  return (
    <form
      action={formAction}
      className="space-y-4 rounded-lg border p-4"
      onSubmit={(event) => {
        if (!window.confirm(t('confirm'))) event.preventDefault();
      }}
    >
      <h3 className="text-title">{t('title')}</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          name="categoryId"
          label={t('category')}
          description={t('categoryHint')}
          error={fields.categoryId}
          defaultValue={values.categoryId ?? ''}
        >
          <option value="">{t('allCategories')}</option>
          <CategoryOptions categories={categories} />
        </SelectField>
        <TextField
          name="commissionPercent"
          label={t('percent')}
          description={t('percentHint')}
          error={fields.commissionPercent}
          defaultValue={values.commissionPercent ?? ''}
          inputMode="decimal"
          dir="ltr"
          pattern={PERCENT_PATTERN}
          required
        />
        <TextField
          name="startsOn"
          type="date"
          label={t('startsOn')}
          description={t('startsOnHint')}
          error={fields.startsOn}
          defaultValue={values.startsOn ?? ''}
          dir="ltr"
        />
      </div>
      <TextareaField
        name="reason"
        label={t('reason')}
        description={t('reasonHint')}
        error={fields.reason}
        defaultValue={values.reason ?? ''}
        dir="auto"
        rows={2}
        maxLength={MAX_REASON_LENGTH}
      />
      <FormError state={state} />
      {state.status === 'success' && <FormSuccess>{t('saved')}</FormSuccess>}
      <SubmitButton>{t('submit')}</SubmitButton>
    </form>
  );
}

/**
 * A promo period: one percent (0% unless given) that replaces every agreement of the store from
 * a day (today when left empty) through its last day.
 */
export function PromoForm({ action }: { action: Action<PromoValues> }) {
  const t = useTranslations('admin.commission.promoForm');
  const [state, formAction] = useActionState(action, IDLE);
  const fields = fieldsOf(state);
  const values = valuesOf(state);
  return (
    <form
      action={formAction}
      className="space-y-4 rounded-lg border p-4"
      onSubmit={(event) => {
        if (!window.confirm(t('confirm'))) event.preventDefault();
      }}
    >
      <h3 className="text-title">{t('title')}</h3>
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField
          name="commissionPercent"
          label={t('percent')}
          description={t('percentHint')}
          error={fields.commissionPercent}
          defaultValue={values.commissionPercent ?? ''}
          inputMode="decimal"
          dir="ltr"
          pattern={PERCENT_PATTERN}
          placeholder="0"
        />
        <TextField
          name="startsOn"
          type="date"
          label={t('startsOn')}
          description={t('startsOnHint')}
          error={fields.startsOn}
          defaultValue={values.startsOn ?? ''}
          dir="ltr"
        />
        <TextField
          name="lastDay"
          type="date"
          label={t('lastDay')}
          description={t('lastDayHint')}
          error={fields.lastDay}
          defaultValue={values.lastDay ?? ''}
          dir="ltr"
          required
        />
      </div>
      <TextareaField
        name="reason"
        label={t('reason')}
        description={t('reasonHint')}
        error={fields.reason}
        defaultValue={values.reason ?? ''}
        dir="auto"
        rows={2}
        maxLength={MAX_REASON_LENGTH}
      />
      <FormError state={state} />
      {state.status === 'success' && <FormSuccess>{t('saved')}</FormSuccess>}
      <SubmitButton>{t('submit')}</SubmitButton>
    </form>
  );
}

interface StatementRunFormProps {
  /** The month before the current one in Cairo: the one the scheduled run issues. */
  defaultMonth: string;
  /** `queueStatementRun` with the locale bound. */
  action: Action<RunValues>;
}

/**
 * Queues the statements a month still lacks, as the run on the 1st does: for a store whose job
 * failed, or lines that closed after the run. A store with a statement for the month is skipped.
 */
export function StatementRunForm({ defaultMonth, action }: StatementRunFormProps) {
  const t = useTranslations('admin.statements.run');
  const format = useFormatter();
  const [state, formAction] = useActionState(action, IDLE);
  const fields = fieldsOf(state);
  const values = valuesOf(state);
  const queued = state.status === 'success' ? Number(state.values?.sellers ?? '0') : undefined;
  return (
    <form
      action={formAction}
      className="space-y-3"
      onSubmit={(event) => {
        if (!window.confirm(t('confirm'))) event.preventDefault();
      }}
    >
      <div className="max-w-xs">
        <TextField
          name="month"
          type="month"
          label={t('month')}
          description={t('monthHint')}
          error={fields.month}
          defaultValue={values.month ?? defaultMonth}
          dir="ltr"
          pattern={MONTH_PATTERN}
          placeholder="2027-01"
          required
        />
      </div>
      <FormError state={state} />
      {queued !== undefined && (
        <FormSuccess>
          {t('queued', { count: queued, n: format.number(queued, 'integer') })}
        </FormSuccess>
      )}
      <SubmitButton>{t('submit')}</SubmitButton>
    </form>
  );
}
