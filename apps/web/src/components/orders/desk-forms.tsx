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
  MAX_COURIER_LENGTH,
  MAX_REASON_LENGTH,
  PROOF_REFERENCE_PATTERN,
  type StepStatus,
  type StepValues,
} from '@/lib/orders/forms';

type Action<V extends object> = (
  state: FormStatus<V>,
  formData: FormData,
) => Promise<FormStatus<V>>;

const fieldsOf = <V extends object>(state: FormStatus<V>) =>
  state.status === 'error' ? state.fields : {};
const valuesOf = <V extends object>(state: FormStatus<V>): Partial<V> =>
  state.status === 'error' ? state.values : {};

/** The steps that cannot be undone ask first. */
const CONFIRMED_STEPS: readonly StepStatus[] = [
  'rejected',
  'delivered',
  'delivery_failed',
  'cancelled',
];
const DESTRUCTIVE_STEPS: readonly StepStatus[] = ['rejected', 'delivery_failed', 'cancelled'];

interface StepFormProps {
  status: StepStatus;
  /** The order's version as the page showed it: a step taken since makes the API refuse. */
  version: number;
  /** Whether the step carries a reason the buyer reads. */
  needsReason: boolean;
  /** `takeOrderStep` with the locale, the store, the order and the status bound. */
  action: Action<StepValues>;
}

/**
 * One step the store's team may take now, as the order's `nextStatuses` lists it: a button, or a
 * short form when the step carries a reason or, for shipping, the courier's details.
 */
export function StepForm({ status, version, needsReason, action }: StepFormProps) {
  const t = useTranslations('orderDesk');
  const [state, formAction] = useActionState(action, IDLE);
  const fields = fieldsOf(state);
  const values = valuesOf(state);
  return (
    <form
      action={formAction}
      className="space-y-3"
      onSubmit={(event) => {
        if (CONFIRMED_STEPS.includes(status) && !window.confirm(t(`steps.${status}.confirm`))) {
          event.preventDefault();
        }
      }}
    >
      <input type="hidden" name="version" value={version} />
      <div>
        <h4 className="text-title">{t(`steps.${status}.title`)}</h4>
        <p className="text-body-sm text-muted-foreground">{t(`steps.${status}.hint`)}</p>
      </div>
      {needsReason && (
        <TextareaField
          name="reason"
          label={t('reason')}
          description={t('reasonHint')}
          error={fields.reason}
          defaultValue={values.reason ?? ''}
          dir="auto"
          rows={2}
          required
          maxLength={MAX_REASON_LENGTH}
        />
      )}
      {status === 'shipped' && <ShipmentFields fields={fields} values={values} />}
      <FormError state={state} />
      <SubmitButton variant={DESTRUCTIVE_STEPS.includes(status) ? 'destructive' : 'default'}>
        {t(`steps.${status}.submit`)}
      </SubmitButton>
    </form>
  );
}

function ShipmentFields({
  fields,
  values,
}: {
  fields: Readonly<Record<string, string>>;
  values: Partial<StepValues>;
}) {
  const t = useTranslations('orderDesk');
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <TextField
        name="courierName"
        label={t('courierName')}
        description={t('courierHint')}
        error={fields.courierName}
        defaultValue={values.courierName ?? ''}
        dir="auto"
        maxLength={MAX_COURIER_LENGTH}
      />
      <TextField
        name="trackingNumber"
        label={t('trackingNumber')}
        error={fields.trackingNumber}
        defaultValue={values.trackingNumber ?? ''}
        dir="ltr"
        maxLength={100}
        pattern={PROOF_REFERENCE_PATTERN}
        autoComplete="off"
      />
    </div>
  );
}

interface StaffStatusFormProps {
  /** The steps staff may take now, from the order's `nextStatuses`. */
  steps: readonly StepStatus[];
  version: number;
  /** `changeOrderStatus` with the locale and the order bound. */
  action: Action<StepValues & { status: string }>;
}

/** Staff move any order one step, always saying why: the history and the audit log keep it. */
export function StaffStatusForm({ steps, version, action }: StaffStatusFormProps) {
  const t = useTranslations('orderDesk.staff');
  const statuses = useTranslations('buyer.orderStatuses');
  const [state, formAction] = useActionState(action, IDLE);
  const fields = fieldsOf(state);
  const values = valuesOf(state);
  return (
    <form
      action={formAction}
      className="space-y-3"
      onSubmit={(event) => {
        if (!window.confirm(t('confirm'))) event.preventDefault();
      }}
    >
      <input type="hidden" name="version" value={version} />
      <div className="max-w-xs">
        <SelectField
          name="status"
          label={t('status')}
          error={fields.status}
          defaultValue={values.status ?? ''}
          required
        >
          <option value="">{t('chooseStatus')}</option>
          {steps.map((step) => (
            <option key={step} value={step}>
              {statuses(step)}
            </option>
          ))}
        </SelectField>
      </div>
      <TextareaField
        name="reason"
        label={t('reason')}
        description={t('reasonHint')}
        error={fields.reason}
        defaultValue={values.reason ?? ''}
        dir="auto"
        rows={2}
        required
        maxLength={MAX_REASON_LENGTH}
      />
      {steps.includes('shipped') && (
        <div className="space-y-1">
          <p className="text-body-sm text-muted-foreground">{t('shipmentHint')}</p>
          <ShipmentFields fields={fields} values={values} />
        </div>
      )}
      <FormError state={state} />
      <SubmitButton>{t('submit')}</SubmitButton>
    </form>
  );
}

interface RejectProofFormProps {
  /** `rejectMyProof` or `rejectDeskProof` with the ids bound. */
  action: Action<{ reason: string }>;
}

/** Turns down one proof that does not show the money; the buyer reads the reason. */
export function RejectProofForm({ action }: RejectProofFormProps) {
  const t = useTranslations('orderDesk.payment');
  const [state, formAction] = useActionState(action, IDLE);
  const fields = fieldsOf(state);
  const values = valuesOf(state);
  if (state.status === 'success') return <FormSuccess>{t('proofRejected')}</FormSuccess>;
  return (
    <details className="rounded-lg border p-3">
      <summary className="cursor-pointer text-label">{t('rejectProof')}</summary>
      <form action={formAction} className="mt-3 space-y-3">
        <TextareaField
          name="reason"
          label={t('rejectReason')}
          description={t('rejectReasonHint')}
          error={fields.reason}
          defaultValue={values.reason ?? ''}
          dir="auto"
          rows={2}
          required
          maxLength={MAX_REASON_LENGTH}
        />
        <FormError state={state} />
        <SubmitButton variant="destructive" size="sm">
          {t('rejectSubmit')}
        </SubmitButton>
      </form>
    </details>
  );
}

interface RefundFormProps {
  /** The payment's version as the page showed it. */
  version: number;
  /** `refundMyPayment` or `refundDeskPayment` with the ids bound. */
  action: Action<{ reference: string }>;
}

/** Records that the money went back to the buyer, with the transfer's reference when there is one. */
export function RefundForm({ version, action }: RefundFormProps) {
  const t = useTranslations('orderDesk.payment');
  const [state, formAction] = useActionState(action, IDLE);
  const fields = fieldsOf(state);
  const values = valuesOf(state);
  return (
    <form
      action={formAction}
      className="space-y-3"
      onSubmit={(event) => {
        if (!window.confirm(t('refundConfirm'))) event.preventDefault();
      }}
    >
      <input type="hidden" name="version" value={version} />
      <TextField
        name="reference"
        label={t('refundReference')}
        description={t('refundReferenceHint')}
        error={fields.reference}
        defaultValue={values.reference ?? ''}
        dir="ltr"
        maxLength={100}
        pattern={PROOF_REFERENCE_PATTERN}
        autoComplete="off"
      />
      <FormError state={state} />
      <SubmitButton>{t('refundSubmit')}</SubmitButton>
    </form>
  );
}

interface InstapayFormProps {
  /** The address in use, null while InstaPay is off. */
  address: string | null;
  /** The account's version; 0 for a store that never had one. */
  version: number;
  /** `setMyInstapay` or `setSellerInstapay` with the ids bound. */
  action: Action<{ address: string }>;
}

/**
 * Where buyers send InstaPay money: an InstaPay address (name@instapay) or the mobile number
 * registered with InstaPay. A store without one takes cash on delivery only.
 */
export function InstapayForm({ address, version, action }: InstapayFormProps) {
  const t = useTranslations('orderDesk.instapay');
  const [state, formAction] = useActionState(action, IDLE);
  const fields = fieldsOf(state);
  const values = valuesOf(state);
  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="version" value={version} />
      <TextField
        name="address"
        label={t('address')}
        description={t('addressHint')}
        error={fields.address}
        defaultValue={values.address ?? address ?? ''}
        dir="ltr"
        maxLength={80}
        autoComplete="off"
        required
      />
      <FormError state={state} />
      {state.status === 'success' && <FormSuccess>{t('saved')}</FormSuccess>}
      <div className="flex flex-wrap gap-2">
        <SubmitButton>{t('save')}</SubmitButton>
        {address !== null && (
          <SubmitButton
            variant="outline"
            name="turnOff"
            value="true"
            formNoValidate
            onClick={(event) => {
              if (!window.confirm(t('turnOffConfirm'))) event.preventDefault();
            }}
          >
            {t('turnOff')}
          </SubmitButton>
        )}
      </div>
    </form>
  );
}
