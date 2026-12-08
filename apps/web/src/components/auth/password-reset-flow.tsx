'use client';

import { useTranslations } from 'next-intl';
import { useActionState, useState } from 'react';
import { FormError } from '@/components/forms/form-messages';
import { SubmitButton } from '@/components/forms/submit-button';
import { TextField } from '@/components/forms/text-field';
import { Button } from '@/components/ui/button';
import type { ResetValues } from '@/lib/auth/actions';
import { type FormStatus, IDLE } from '@/lib/forms';

type ResetAction = (
  state: FormStatus<ResetValues>,
  formData: FormData,
) => Promise<FormStatus<ResetValues>>;

interface PasswordResetFlowProps {
  requestAction: ResetAction;
  confirmAction: ResetAction;
}

/**
 * Two steps on one page: ask for a code, then use it with a new password. The second step shows
 * as soon as the first succeeded, whether or not an account exists (the API never says).
 */
export function PasswordResetFlow({ requestAction, confirmAction }: PasswordResetFlowProps) {
  const t = useTranslations('auth');
  const [requested, requestFormAction] = useActionState(requestAction, IDLE);
  const [confirmed, confirmFormAction] = useActionState(confirmAction, IDLE);
  // "Try again" goes back to step one until the next request succeeds (a new state object).
  const [startedOverFrom, setStartedOverFrom] = useState<FormStatus<ResetValues> | null>(null);
  const identifier =
    requested.status === 'success' && startedOverFrom !== requested
      ? requested.values?.identifier
      : undefined;

  if (identifier === undefined) {
    const values = requested.status === 'error' ? requested.values : {};
    const fields = requested.status === 'error' ? requested.fields : {};
    return (
      <form action={requestFormAction} className="space-y-4">
        <h1 className="text-title">{t('reset.title')}</h1>
        <p className="text-body-sm text-muted-foreground">{t('reset.intro')}</p>
        <FormError state={requested} />
        <TextField
          name="identifier"
          label={t('fields.identifier')}
          description={t('fields.identifierHint')}
          error={fields.identifier}
          defaultValue={values.identifier}
          autoComplete="username"
          inputMode="email"
          dir="ltr"
          required
        />
        <SubmitButton className="w-full">{t('reset.submit')}</SubmitButton>
      </form>
    );
  }

  const fields = confirmed.status === 'error' ? confirmed.fields : {};
  return (
    <form action={confirmFormAction} className="space-y-4">
      <h1 className="text-title">{t('reset.confirmTitle')}</h1>
      <p className="text-body-sm text-muted-foreground">
        {t.rich('reset.sent', {
          identifier,
          // The address stays one left-to-right run inside the Arabic sentence.
          id: (chunks) => <bdi dir="ltr">{chunks}</bdi>,
        })}
      </p>
      <input type="hidden" name="identifier" value={identifier} />
      <FormError state={confirmed} />
      <TextField
        name="code"
        label={t('fields.code')}
        description={t('fields.codeHint')}
        error={fields.code}
        autoComplete="one-time-code"
        inputMode="numeric"
        pattern="[0-9]{6}"
        maxLength={6}
        dir="ltr"
        required
      />
      <TextField
        name="newPassword"
        type="password"
        label={t('fields.newPassword')}
        description={t('fields.passwordHint')}
        error={fields.newPassword}
        autoComplete="new-password"
        dir="ltr"
        minLength={8}
        maxLength={128}
        required
      />
      <SubmitButton className="w-full">{t('reset.confirm')}</SubmitButton>
      <Button
        type="button"
        variant="link"
        className="w-full"
        onClick={() => {
          setStartedOverFrom(requested);
        }}
      >
        {t('reset.again')}
      </Button>
    </form>
  );
}
