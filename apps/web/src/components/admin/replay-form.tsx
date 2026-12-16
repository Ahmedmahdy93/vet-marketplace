'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { FormError, FormSuccess } from '@/components/forms/form-messages';
import { SubmitButton } from '@/components/forms/submit-button';
import { type FormStatus, IDLE } from '@/lib/forms';

type ReplayAction = (
  state: FormStatus<{ replayed: string }>,
  formData: FormData,
) => Promise<FormStatus<{ replayed: string }>>;

/** Gives the failed events another round of tries; says how many went back in the queue. */
export function ReplayForm({ action }: { action: ReplayAction }) {
  const t = useTranslations('admin.analytics.replay');
  const format = useFormatter();
  const [state, formAction] = useActionState(action, IDLE);
  const replayed = state.status === 'success' ? Number(state.values?.replayed ?? 0) : undefined;
  return (
    <form
      action={formAction}
      className="space-y-3"
      onSubmit={(event) => {
        if (!window.confirm(t('confirm'))) event.preventDefault();
      }}
    >
      <SubmitButton variant="outline">{t('submit')}</SubmitButton>
      <FormError state={state} />
      {replayed !== undefined && (
        <FormSuccess>
          {t('done', { count: replayed, n: format.number(replayed, 'integer') })}
        </FormSuccess>
      )}
    </form>
  );
}
