'use client';

import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { FormError, FormSuccess } from '@/components/forms/form-messages';
import { SubmitButton } from '@/components/forms/submit-button';
import { Switch } from '@/components/ui/switch';
import type { ConsentValues } from '@/lib/account/actions';
import { type FormStatus, IDLE } from '@/lib/forms';

interface ConsentFormProps {
  action: (
    state: FormStatus<ConsentValues>,
    formData: FormData,
  ) => Promise<FormStatus<ConsentValues>>;
  /** The account's current choice. */
  analytics: boolean;
}

export function ConsentForm({ action, analytics }: ConsentFormProps) {
  const t = useTranslations('account.privacy.analytics');
  const [state, formAction] = useActionState(action, IDLE);
  const checked =
    state.status === 'idle' || state.values?.analytics === undefined
      ? analytics
      : state.values.analytics === 'on';

  return (
    <form action={formAction} className="space-y-4">
      <FormError state={state} />
      {state.status === 'success' && <FormSuccess>{t('saved')}</FormSuccess>}
      <div className="flex items-center justify-between gap-4">
        <span id="analytics-label" className="text-label">
          {t('label')}
        </span>
        <Switch name="analytics" defaultChecked={checked} aria-labelledby="analytics-label" />
      </div>
      <SubmitButton variant="outline">{t('submit')}</SubmitButton>
    </form>
  );
}
