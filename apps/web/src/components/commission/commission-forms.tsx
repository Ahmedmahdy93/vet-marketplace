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
  AMOUNT_PATTERN,
  type AgreementValues,
  type CorrectionValues,
  MAX_SETTLEMENT_REASON_LENGTH,
  MAX_SETTLEMENT_REFERENCE_LENGTH,
  MONTH_PATTERN,
  PERCENT_PATTERN,
  type PromoValues,
  type RunValues,
  SETTLEMENT_METHODS,
  type SettlementPaymentValues,
  SIGNED_AMOUNT_PATTERN,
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

interface SettlementPaymentFormProps {
  /** What the store still owes, the amount the form starts from. */
  balance: string;
  /** Today in Cairo: the latest day the money can have arrived, and the form's default. */
  today: string;
  /** A key rendered with the form, so a second click records the payment once. */
  idempotencyKey: string;
  /** `recordSettlementPayment` with the locale, the statement and its version bound. */
  action: Action<SettlementPaymentValues>;
}

/**
 * Money a store paid towards its statement: how much (at most the balance), how, the transfer's
 * or receipt's number, and the day it arrived. A balance of zero settles the statement.
 */
export function SettlementPaymentForm({
  balance,
  today,
  idempotencyKey,
  action,
}: SettlementPaymentFormProps) {
  const t = useTranslations('admin.statements.payment');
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
      {state.status === 'success' && <FormSuccess>{t('recorded')}</FormSuccess>}
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          name="amount"
          label={t('amount')}
          description={t('amountHint')}
          error={fields.amount}
          defaultValue={values.amount ?? balance}
          inputMode="decimal"
          dir="ltr"
          pattern={AMOUNT_PATTERN}
          autoComplete="off"
          required
        />
        <SelectField
          name="method"
          label={t('method')}
          error={fields.method}
          defaultValue={values.method ?? 'bank_transfer'}
          required
        >
          {SETTLEMENT_METHODS.map((method) => (
            <option key={method} value={method}>
              {t(`methods.${method}`)}
            </option>
          ))}
        </SelectField>
        <TextField
          name="receivedOn"
          type="date"
          label={t('receivedOn')}
          description={t('receivedOnHint')}
          error={fields.receivedOn}
          defaultValue={values.receivedOn ?? today}
          max={today}
          dir="ltr"
          required
        />
        <TextField
          name="reference"
          label={t('reference')}
          description={t('referenceHint')}
          error={fields.reference}
          defaultValue={values.reference ?? ''}
          dir="ltr"
          autoComplete="off"
          maxLength={MAX_SETTLEMENT_REFERENCE_LENGTH}
        />
      </div>
      <FormError
        state={state}
        message={
          state.status === 'error' && state.messageKey === 'missing' ? t('missing') : undefined
        }
      />
      <SubmitButton>{t('submit')}</SubmitButton>
    </form>
  );
}

/**
 * A correction for a store's next statement: a negative amount credits the store, a positive one
 * charges it, with the reason the store reads on the statement.
 */
/**
 * A correction for a store's next statement. `idempotencyKey` is new on every render of the page,
 * so a second click (or a retry after a lost answer) records the correction once.
 */
export function CorrectionForm({
  action,
  idempotencyKey,
}: {
  action: Action<CorrectionValues>;
  idempotencyKey: string;
}) {
  const t = useTranslations('admin.statements.correction');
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
      <p className="max-w-prose text-body-sm text-muted-foreground">{t('intro')}</p>
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <TextField
        name="amount"
        label={t('amount')}
        description={t('amountHint')}
        error={fields.amount}
        defaultValue={values.amount ?? ''}
        inputMode="decimal"
        dir="ltr"
        pattern={SIGNED_AMOUNT_PATTERN}
        autoComplete="off"
        required
        className="max-w-64"
      />
      <TextareaField
        name="reason"
        label={t('reason')}
        description={t('reasonHint')}
        error={fields.reason}
        defaultValue={values.reason ?? ''}
        dir="auto"
        rows={2}
        maxLength={MAX_SETTLEMENT_REASON_LENGTH}
        required
      />
      <FormError state={state} />
      {state.status === 'success' && <FormSuccess>{t('recorded')}</FormSuccess>}
      <SubmitButton>{t('submit')}</SubmitButton>
    </form>
  );
}
