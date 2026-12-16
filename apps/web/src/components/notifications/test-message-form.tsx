'use client';

import { Send } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { FormError, FormSuccess } from '@/components/forms/form-messages';
import { SubmitButton } from '@/components/forms/submit-button';
import { TextField } from '@/components/forms/text-field';
import { DeliveryRow } from '@/components/notifications/delivery-row';
import type { TestMessageState } from '@/lib/notifications/actions';
import { CHANNELS } from '@/lib/notifications/forms';

interface TestMessageFormProps {
  /** The staff member's own id: the usual recipient of a test. */
  defaultUserId: string;
  action: (state: TestMessageState, formData: FormData) => Promise<TestMessageState>;
}

/** Sends the test template to one person in their language; the rows below say what happened per channel. */
export function TestMessageForm({ defaultUserId, action }: TestMessageFormProps) {
  const t = useTranslations('admin.notifications.testMessage');
  const tChannels = useTranslations('admin.notifications.channels');
  const [state, formAction] = useActionState(action, { status: 'idle' });
  const values = state.status === 'error' || state.status === 'success' ? state.values : {};
  const fields = state.status === 'error' ? state.fields : {};

  return (
    <div className="space-y-6">
      <form action={formAction} className="space-y-4">
        <FormError state={state} />
        {state.status === 'success' && <FormSuccess>{t('sent')}</FormSuccess>}
        <TextField
          name="userId"
          label={t('userId')}
          description={t('userIdHint')}
          error={fields.userId}
          defaultValue={values.userId ?? defaultUserId}
          dir="ltr"
          maxLength={36}
          autoComplete="off"
          required
        />
        <fieldset className="space-y-2">
          <legend className="text-label">{t('channels')}</legend>
          <p className="text-caption text-muted-foreground">{t('channelsHint')}</p>
          <div className="flex flex-wrap gap-3">
            {CHANNELS.map((channel) => (
              <label key={channel} className="flex items-center gap-2 rounded-md border px-3 py-2">
                <input
                  type="checkbox"
                  name="channels"
                  value={channel}
                  className="size-5 accent-primary"
                />
                <span className="text-body">{tChannels(channel)}</span>
              </label>
            ))}
          </div>
          {fields.channels !== undefined && (
            <p role="alert" className="text-caption text-destructive">
              {fields.channels}
            </p>
          )}
        </fieldset>
        <SubmitButton>
          <Send aria-hidden="true" className="rtl:-scale-x-100" />
          {t('submit')}
        </SubmitButton>
      </form>
      {state.status === 'success' && (
        <ul className="divide-y rounded-xl border bg-card">
          {state.deliveries.map((delivery) => (
            <DeliveryRow key={delivery.id} delivery={delivery} />
          ))}
        </ul>
      )}
    </div>
  );
}
