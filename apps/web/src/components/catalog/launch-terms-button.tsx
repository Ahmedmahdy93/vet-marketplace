'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { FormError, FormSuccess } from '@/components/forms/form-messages';
import { SubmitButton } from '@/components/forms/submit-button';
import type { LaunchTermsValues } from '@/lib/catalog/actions';
import { type FormStatus, IDLE } from '@/lib/forms';

interface LaunchTermsButtonProps {
  action: (
    state: FormStatus<LaunchTermsValues>,
    formData: FormData,
  ) => Promise<FormStatus<LaunchTermsValues>>;
}

/** Loads the spec's launch list of terms once and says how many were new. */
export function LaunchTermsButton({ action }: LaunchTermsButtonProps) {
  const t = useTranslations('admin.catalog.terms.launch');
  const format = useFormatter();
  const [state, formAction] = useActionState(action, IDLE);
  const count = (value: string | undefined) => {
    const n = Number(value ?? '0');
    return { count: n, n: format.number(n, 'integer') };
  };
  return (
    <form action={formAction} className="space-y-3">
      <p className="text-body-sm text-muted-foreground">{t('intro')}</p>
      <SubmitButton variant="outline" size="sm">
        {t('button')}
      </SubmitButton>
      <FormError state={state} />
      {state.status === 'success' && (
        <FormSuccess>
          {t('created', count(state.values?.created))}{' '}
          {t('existing', count(state.values?.existing))}
        </FormSuccess>
      )}
    </form>
  );
}
