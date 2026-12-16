'use client';

import { useActionState } from 'react';
import { FormError, FormSuccess } from '@/components/forms/form-messages';
import { SubmitButton } from '@/components/forms/submit-button';
import { TextareaField } from '@/components/forms/textarea-field';
import type { ButtonProps } from '@/components/ui/button';
import { type FormStatus, IDLE } from '@/lib/forms';

type ReasonAction = (
  state: FormStatus<{ reason: string }>,
  formData: FormData,
) => Promise<FormStatus<{ reason: string }>>;

interface ReasonFormProps {
  /** Labels come translated from the page. */
  label: string;
  hint?: string | undefined;
  submit: string;
  /** Shown once the step went through, when the page stays as it is until refreshed. */
  success: string;
  /** Asked before a step that cannot be undone. */
  confirmMessage?: string | undefined;
  /** Whether the API wants words: the browser then refuses an empty field. */
  required?: boolean;
  maxLength: number;
  variant?: ButtonProps['variant'];
  /** A Server Action with the locale and ids bound, reading `reason`. */
  action: ReasonAction;
}

/** One step that takes a reason: rejecting or declining a quote, disputing a claim. */
export function ReasonForm({
  label,
  hint,
  submit,
  success,
  confirmMessage,
  required = false,
  maxLength,
  variant = 'outline',
  action,
}: ReasonFormProps) {
  const [state, formAction] = useActionState(action, IDLE);
  if (state.status === 'success') return <FormSuccess>{success}</FormSuccess>;
  const values = state.status === 'error' ? state.values : {};
  const fields = state.status === 'error' ? state.fields : {};
  return (
    <form
      action={formAction}
      className="space-y-3"
      onSubmit={(event) => {
        if (confirmMessage !== undefined && !window.confirm(confirmMessage)) event.preventDefault();
      }}
    >
      <TextareaField
        name="reason"
        label={label}
        description={hint}
        error={fields.reason}
        defaultValue={values.reason ?? ''}
        dir="auto"
        rows={2}
        maxLength={maxLength}
        required={required}
      />
      <FormError state={state} />
      <SubmitButton variant={variant}>{submit}</SubmitButton>
    </form>
  );
}
