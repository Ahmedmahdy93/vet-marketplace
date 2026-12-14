'use client';

import { useTranslations } from 'next-intl';
import { useActionState, useState } from 'react';
import { FormError, FormSuccess } from '@/components/forms/form-messages';
import { SubmitButton } from '@/components/forms/submit-button';
import { Textarea } from '@/components/ui/textarea';
import { type FormStatus, IDLE } from '@/lib/forms';
import {
  type CommandValues,
  isSellerCommand,
  MAX_REASON_LENGTH,
  needsReason,
  sellerCommandsFor,
  type SellerStatus,
} from '@/lib/sellers/forms';

interface SellerCommandFormProps {
  status: SellerStatus;
  version: number;
  action: (
    state: FormStatus<CommandValues>,
    formData: FormData,
  ) => Promise<FormStatus<CommandValues>>;
}

const DESTRUCTIVE = ['suspend', 'close'];

/**
 * The next step for a seller: approve, suspend, reinstate or close, as its status allows. A
 * suspension needs the reason the seller reads; the others may carry one for the history.
 */
export function SellerCommandForm({ status, version, action }: SellerCommandFormProps) {
  const t = useTranslations('admin.sellers.commands');
  const [state, formAction] = useActionState(action, IDLE);
  const values = state.status === 'error' ? state.values : {};
  const fields = state.status === 'error' ? state.fields : {};
  const commands = sellerCommandsFor(status);
  const [command, setCommand] = useState(
    isSellerCommand(values.command) ? values.command : undefined,
  );
  const chosen = command !== undefined && commands.includes(command) ? command : undefined;

  if (commands.length === 0) {
    return <p className="text-body-sm text-muted-foreground">{t('none')}</p>;
  }

  return (
    <form action={formAction} className="space-y-4">
      <FormError
        state={state}
        message={
          state.status === 'error' && state.messageKey === 'missing' ? t('missing') : undefined
        }
      />
      {state.status === 'success' && <FormSuccess>{t('done')}</FormSuccess>}
      <input type="hidden" name="version" value={version} />
      <fieldset className="space-y-2">
        <legend className="mb-2 text-label">{t('question')}</legend>
        {commands.map((option) => (
          <label
            key={option}
            className="grid grid-cols-[auto_1fr] items-start gap-x-3 rounded-md border p-3 has-checked:border-primary has-checked:bg-primary/5"
          >
            <input
              type="radio"
              name="command"
              value={option}
              required
              checked={chosen === option}
              onChange={() => {
                setCommand(option);
              }}
              className="mt-0.5 size-5 accent-primary"
            />
            <span className="text-body">{t(option)}</span>
            <span className="col-start-2 text-caption text-muted-foreground">
              {t(`${option}Hint`)}
            </span>
          </label>
        ))}
        {fields.command !== undefined && (
          <p className="text-caption text-destructive">{fields.command}</p>
        )}
      </fieldset>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="seller-command-reason" className="text-label">
          {t('reason')}
        </label>
        <Textarea
          id="seller-command-reason"
          name="reason"
          rows={3}
          maxLength={MAX_REASON_LENGTH}
          defaultValue={values.reason}
          required={chosen !== undefined && needsReason(chosen)}
          aria-invalid={fields.reason !== undefined}
          dir="auto"
        />
        <p className="text-caption text-muted-foreground">{t('reasonHint')}</p>
        {fields.reason !== undefined && (
          <p className="text-caption text-destructive">{fields.reason}</p>
        )}
      </div>
      <SubmitButton
        variant={chosen !== undefined && DESTRUCTIVE.includes(chosen) ? 'destructive' : 'default'}
      >
        {chosen === undefined ? t('submit') : t(chosen)}
      </SubmitButton>
    </form>
  );
}
