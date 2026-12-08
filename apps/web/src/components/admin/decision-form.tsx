'use client';

import { useTranslations } from 'next-intl';
import { useActionState, useState } from 'react';
import { FormError } from '@/components/forms/form-messages';
import { SubmitButton } from '@/components/forms/submit-button';
import { Textarea } from '@/components/ui/textarea';
import { DECISIONS, type DecisionValues, isDecision } from '@/lib/admin/forms';
import { type FormStatus, IDLE } from '@/lib/forms';

interface DecisionFormProps {
  action: (
    state: FormStatus<DecisionValues>,
    formData: FormData,
  ) => Promise<FormStatus<DecisionValues>>;
}

/** Approve or reject a verification request; a rejection needs the reason the buyer will read. */
export function DecisionForm({ action }: DecisionFormProps) {
  const t = useTranslations('admin.verifications.decision');
  const [state, formAction] = useActionState(action, IDLE);
  const values = state.status === 'error' ? state.values : {};
  const fields = state.status === 'error' ? state.fields : {};
  const [decision, setDecision] = useState(
    isDecision(values.decision) ? values.decision : undefined,
  );
  const rejecting = decision === 'rejected';

  return (
    <form action={formAction} className="space-y-4">
      <FormError state={state} />
      <fieldset className="space-y-2">
        <legend className="mb-2 text-label">{t('question')}</legend>
        {DECISIONS.map((option) => (
          <label
            key={option}
            className="grid grid-cols-[auto_1fr] items-start gap-x-3 rounded-md border p-3 has-checked:border-primary has-checked:bg-primary/5"
          >
            <input
              type="radio"
              name="decision"
              value={option}
              required
              checked={decision === option}
              onChange={() => {
                setDecision(option);
              }}
              className="mt-0.5 size-5 accent-primary"
            />
            <span className="text-body">{t(option)}</span>
            <span className="col-start-2 text-caption text-muted-foreground">
              {t(`${option}Hint`)}
            </span>
          </label>
        ))}
        {fields.decision !== undefined && (
          <p className="text-caption text-destructive">{fields.decision}</p>
        )}
      </fieldset>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="reason" className="text-label">
          {t('reason')}
        </label>
        <Textarea
          id="reason"
          name="reason"
          rows={3}
          maxLength={500}
          defaultValue={values.reason}
          required={rejecting}
          aria-invalid={fields.reason !== undefined}
        />
        <p className="text-caption text-muted-foreground">{t('reasonHint')}</p>
        {fields.reason !== undefined && (
          <p className="text-caption text-destructive">{fields.reason}</p>
        )}
      </div>
      <SubmitButton variant={rejecting ? 'destructive' : 'default'}>
        {t(rejecting ? 'submitReject' : 'submitVerify')}
      </SubmitButton>
    </form>
  );
}
