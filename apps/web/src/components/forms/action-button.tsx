'use client';

import { type ReactNode, useActionState } from 'react';
import { FormError } from '@/components/forms/form-messages';
import { SubmitButton } from '@/components/forms/submit-button';
import type { ButtonProps } from '@/components/ui/button';
import { type FormStatus, IDLE } from '@/lib/forms';
import { cn } from '@/lib/utils';

interface ActionButtonProps extends Omit<ButtonProps, 'type' | 'onClick' | 'children'> {
  /** A Server Action with its ids already bound by the page. */
  action: (state: FormStatus, formData: FormData) => Promise<FormStatus>;
  /** Asked before a step that cannot be undone. */
  confirmMessage?: string | undefined;
  children: ReactNode;
}

/** One button that runs a Server Action and shows its failure under itself. */
export function ActionButton({
  action,
  confirmMessage,
  children,
  className,
  ...button
}: ActionButtonProps) {
  const [state, formAction] = useActionState(action, IDLE);
  return (
    <form
      action={formAction}
      className={cn('inline-flex flex-col items-start gap-2', className)}
      onSubmit={(event) => {
        if (confirmMessage !== undefined && !window.confirm(confirmMessage)) event.preventDefault();
      }}
    >
      <SubmitButton {...button}>{children}</SubmitButton>
      <FormError state={state} />
    </form>
  );
}
